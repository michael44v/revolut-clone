<?php
/**
 * Investing account helpers.
 *
 * The investing account is a separate USD pot the user funds from any currency
 * wallet. Trading margin and P&L post here, so performance is measured against
 * net deposits (ROI) instead of the user's entire balance.
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/wallet_functions.php';
require_once __DIR__ . '/notification_functions.php';
require_once __DIR__ . '/pin_functions.php';

/**
 * Return the user's investing account, creating an empty one on first use.
 */
function get_investment_account(int $userId): array {
    $conn = get_db_connection();

    $stmt = $conn->prepare("INSERT INTO investment_accounts (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id = user_id");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $stmt->close();

    $stmt = $conn->prepare("SELECT id, currency, balance_minor, net_deposited_minor FROM investment_accounts WHERE user_id = ? LIMIT 1");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    return [
        'id' => (int) ($row['id'] ?? 0),
        'currency' => $row['currency'] ?? 'USD',
        'balanceMinor' => (int) ($row['balance_minor'] ?? 0),
        'netDepositedMinor' => (int) ($row['net_deposited_minor'] ?? 0),
    ];
}

/**
 * Live investing stats: cash, open-position P&L, realised P&L, equity and ROI.
 */
function investment_snapshot(int $userId): array {
    $conn = get_db_connection();
    $account = get_investment_account($userId);

    $stmt = $conn->prepare(
        "SELECT p.side, p.size, p.entry_price, p.margin_minor, m.last_price
         FROM positions p JOIN markets m ON m.id = p.market_id
         WHERE p.user_id = ? AND p.status = 'open'"
    );
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $res = $stmt->get_result();

    $unrealizedMinor = 0;
    $openMarginMinor = 0;
    $openPositions = 0;
    while ($row = $res->fetch_assoc()) {
        $entry = (float) $row['entry_price'];
        $current = (float) ($row['last_price'] ?? $entry);
        $size = (float) $row['size'];
        $pnl = $row['side'] === 'long' ? ($current - $entry) * $size : ($entry - $current) * $size;
        $unrealizedMinor += (int) round($pnl * 100);
        $openMarginMinor += (int) $row['margin_minor'];
        $openPositions++;
    }
    $stmt->close();

    $stmt = $conn->prepare("SELECT COALESCE(SUM(realized_pnl_minor), 0) AS realized FROM positions WHERE user_id = ? AND status = 'closed'");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $realizedMinor = (int) ($stmt->get_result()->fetch_assoc()['realized'] ?? 0);
    $stmt->close();

    // Money already taken back out is part of the return, not a loss: P&L is
    // (equity + withdrawn) - deposited, and ROI is measured against deposits.
    $stmt = $conn->prepare("SELECT COALESCE(SUM(amount_minor), 0) AS withdrawn FROM transactions WHERE user_id = ? AND category = 'Investing' AND type = 'credit' AND reference LIKE 'INV-WDR%'");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $withdrawnMinor = (int) ($stmt->get_result()->fetch_assoc()['withdrawn'] ?? 0);
    $stmt->close();

    $balanceMinor = $account['balanceMinor'];
    $netDepositedMinor = $account['netDepositedMinor'];
    $equityMinor = $balanceMinor + $unrealizedMinor;
    $totalPnlMinor = ($equityMinor + $withdrawnMinor) - $netDepositedMinor;
    $roiPercent = $netDepositedMinor > 0
        ? round(($totalPnlMinor / $netDepositedMinor) * 100, 2)
        : 0.0;

    return [
        'currency' => $account['currency'],
        'balanceMinor' => $balanceMinor,
        'balance' => minor_to_amount($balanceMinor),
        'netDepositedMinor' => $netDepositedMinor,
        'netDeposited' => minor_to_amount($netDepositedMinor),
        'unrealizedPnlMinor' => $unrealizedMinor,
        'unrealizedPnl' => minor_to_amount($unrealizedMinor),
        'realizedPnlMinor' => $realizedMinor,
        'realizedPnl' => minor_to_amount($realizedMinor),
        'totalPnlMinor' => $totalPnlMinor,
        'totalPnl' => minor_to_amount($totalPnlMinor),
        'totalWithdrawnMinor' => $withdrawnMinor,
        'totalWithdrawn' => minor_to_amount($withdrawnMinor),
        'equityMinor' => $equityMinor,
        'equity' => minor_to_amount($equityMinor),
        'roiPercent' => $roiPercent,
        'openPositions' => $openPositions,
        'openMarginMinor' => $openMarginMinor,
        'openMargin' => minor_to_amount($openMarginMinor),
        'asOf' => date('c'),
    ];
}

/**
 * Move money from a currency wallet into the investing account.
 *
 * @param int    $amountMinor Amount in the source currency's minor units.
 */
function investment_deposit(int $userId, string $currency, int $amountMinor): array {
    $currency = strtoupper(trim($currency));

    if ($amountMinor <= 0) {
        throw new Exception('Enter an amount greater than zero');
    }
    if (!validate_supported_currency($currency)) {
        throw new Exception('Unsupported currency');
    }

    $rates = get_all_rates_to_usd();
    $rate = (float) ($rates[$currency] ?? 0);
    if ($rate <= 0) {
        throw new Exception("No exchange rate available for {$currency}");
    }

    $usdMinor = (int) round($amountMinor * $rate);
    if ($usdMinor <= 0) {
        throw new Exception('Amount is too small to invest');
    }

    $conn = get_db_connection();
    $conn->begin_transaction();

    try {
        $wallet = get_wallet_by_currency($userId, $currency);
        if (!$wallet) {
            throw new Exception("{$currency} wallet not found");
        }

        $stmt = $conn->prepare("SELECT balance_minor FROM wallets WHERE id = ? FOR UPDATE");
        $stmt->bind_param("i", $wallet['internalId']);
        $stmt->execute();
        $walletBalance = (int) ($stmt->get_result()->fetch_assoc()['balance_minor'] ?? 0);
        $stmt->close();

        if ($walletBalance < $amountMinor) {
            throw new Exception(sprintf(
                'Insufficient %s balance: %s%s available',
                $currency,
                $wallet['symbol'],
                number_format(minor_to_amount($walletBalance), 2)
            ));
        }

        $stmt = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor - ? WHERE id = ?");
        $stmt->bind_param("ii", $amountMinor, $wallet['internalId']);
        $stmt->execute();
        $stmt->close();

        $account = get_investment_account($userId);
        $stmt = $conn->prepare("UPDATE investment_accounts SET balance_minor = balance_minor + ?, net_deposited_minor = net_deposited_minor + ? WHERE id = ?");
        $stmt->bind_param("iii", $usdMinor, $usdMinor, $account['id']);
        $stmt->execute();
        $stmt->close();

        $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
        $title = 'Moved to investing account';
        $subtitle = 'Funding from ' . $currency . ' account · $' . number_format(minor_to_amount($usdMinor), 2);
        $category = 'Investing';
        $iconName = 'TrendingUp';
        $type = 'debit';
        $status = 'completed';
        $symbol = $wallet['symbol'];
        $reference = 'INV-DEP-' . strtoupper(bin2hex(random_bytes(3)));
        $debitMinor = -$amountMinor;

        $stmt = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, idempotency_key, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $idem = 'inv_dep_' . (int) $userId . '_' . uniqid('', true);
        $stmt->bind_param("siisssssssssis", $txUid, $userId, $wallet['internalId'], $idem, $title, $subtitle, $category, $iconName, $type, $status, $currency, $symbol, $debitMinor, $reference);
        $stmt->execute();
        $txId = $stmt->insert_id;
        $stmt->close();

        $descDebit = "Investing deposit debit: {$currency} " . number_format(minor_to_amount($amountMinor), 2);
        $stmt = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, ?, 'debit', ?, ?, ?)");
        $stmt->bind_param("iiiss", $txId, $wallet['internalId'], $amountMinor, $currency, $descDebit);
        $stmt->execute();
        $stmt->close();

        // Credit side of the entry: the investing account has no wallet row.
        $descCredit = "Investing account credit: USD " . number_format(minor_to_amount($usdMinor), 2);
        $stmt = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, NULL, 'credit', ?, 'USD', ?)");
        $stmt->bind_param("iis", $txId, $usdMinor, $descCredit);
        $stmt->execute();
        $stmt->close();

        $conn->commit();

        create_notification(
            $userId,
            'account',
            'Investing account funded',
            'Moved ' . $symbol . number_format(minor_to_amount($amountMinor), 2) . ' (' . $currency . ') into your investing account.',
            'TrendingUp'
        );

        return [
            'usdMinor' => $usdMinor,
            'usdAmount' => minor_to_amount($usdMinor),
            'account' => investment_snapshot($userId),
        ];
    } catch (Exception $e) {
        $conn->rollback();
        throw $e;
    }
}

/**
 * Move money from the investing account back to a currency wallet.
 *
 * @param int    $amountMinor Amount in the destination currency's minor units.
 */
function investment_withdraw(int $userId, string $currency, int $amountMinor, ?string $pin = null): array {
    $currency = strtoupper(trim($currency));

    if ($amountMinor <= 0) {
        throw new Exception('Enter an amount greater than zero');
    }
    if (!validate_supported_currency($currency)) {
        throw new Exception('Unsupported currency');
    }

    if (user_has_pin($userId)) {
        if ($pin === null || $pin === '' || !verify_user_pin($userId, $pin)) {
            throw new Exception('Invalid transaction PIN');
        }
    }

    $rates = get_all_rates_to_usd();
    $rate = (float) ($rates[$currency] ?? 0);
    if ($rate <= 0) {
        throw new Exception("No exchange rate available for {$currency}");
    }

    $usdMinor = (int) round($amountMinor * $rate);
    if ($usdMinor <= 0) {
        throw new Exception('Amount is too small');
    }

    $conn = get_db_connection();
    $conn->begin_transaction();

    try {
        $account = get_investment_account($userId);
        $stmt = $conn->prepare("SELECT balance_minor FROM investment_accounts WHERE id = ? FOR UPDATE");
        $stmt->bind_param("i", $account['id']);
        $stmt->execute();
        $balance = (int) ($stmt->get_result()->fetch_assoc()['balance_minor'] ?? 0);
        $stmt->close();

        if ($balance < $usdMinor) {
            throw new Exception(sprintf(
                'Insufficient investing balance: $%s available, $%s requested',
                number_format(minor_to_amount($balance), 2),
                number_format(minor_to_amount($usdMinor), 2)
            ));
        }

        $stmt = $conn->prepare("UPDATE investment_accounts SET balance_minor = balance_minor - ? WHERE id = ?");
        $stmt->bind_param("ii", $usdMinor, $account['id']);
        $stmt->execute();
        $stmt->close();

        $wallet = get_wallet_by_currency($userId, $currency);
        if (!$wallet) {
            throw new Exception("{$currency} wallet not found");
        }

        $stmt = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE id = ?");
        $stmt->bind_param("ii", $amountMinor, $wallet['internalId']);
        $stmt->execute();
        $stmt->close();

        $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
        $title = 'Withdrawn from investing';
        $subtitle = 'Back to ' . $currency . ' account · $' . number_format(minor_to_amount($usdMinor), 2);
        $category = 'Investing';
        $iconName = 'ArrowUpRight';
        $type = 'credit';
        $status = 'completed';
        $symbol = $wallet['symbol'];
        $reference = 'INV-WDR-' . strtoupper(bin2hex(random_bytes(3)));

        $stmt = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, idempotency_key, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $idem = 'inv_wdr_' . (int) $userId . '_' . uniqid('', true);
        $stmt->bind_param("siisssssssssis", $txUid, $userId, $wallet['internalId'], $idem, $title, $subtitle, $category, $iconName, $type, $status, $currency, $symbol, $amountMinor, $reference);
        $stmt->execute();
        $txId = $stmt->insert_id;
        $stmt->close();

        $descCredit = "Investing withdrawal credit: {$currency} " . number_format(minor_to_amount($amountMinor), 2);
        $stmt = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, ?, 'credit', ?, ?, ?)");
        $stmt->bind_param("iiiss", $txId, $wallet['internalId'], $amountMinor, $currency, $descCredit);
        $stmt->execute();
        $stmt->close();

        $descDebit = "Investing account debit: USD " . number_format(minor_to_amount($usdMinor), 2);
        $stmt = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, NULL, 'debit', ?, 'USD', ?)");
        $stmt->bind_param("iis", $txId, $usdMinor, $descDebit);
        $stmt->execute();
        $stmt->close();

        $conn->commit();

        create_notification(
            $userId,
            'account',
            'Investing withdrawal complete',
            'Moved ' . $symbol . number_format(minor_to_amount($amountMinor), 2) . ' from your investing account to ' . $currency . '.',
            'ArrowUpRight'
        );

        return [
            'usdMinor' => $usdMinor,
            'usdAmount' => minor_to_amount($usdMinor),
            'account' => investment_snapshot($userId),
        ];
    } catch (Exception $e) {
        $conn->rollback();
        throw $e;
    }
}
