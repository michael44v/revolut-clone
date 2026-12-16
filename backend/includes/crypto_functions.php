<?php
/**
 * Procedural Crypto Holdings & Conversion Functions
 *
 * Holdings are stored in "units" (1 coin = 100,000,000 units, i.e. 8 decimals)
 * so no floats are used for asset quantities. Fiat amounts remain integer minor
 * units and are derived from the exchange_rates table.
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/wallet_functions.php';
require_once __DIR__ . '/notification_functions.php';
require_once __DIR__ . '/rewards_functions.php';

define('CRYPTO_UNITS_PER_COIN', 100000000);

function crypto_amount_to_units($amount): int {
    return (int) round(((float) $amount) * CRYPTO_UNITS_PER_COIN);
}

function crypto_units_to_amount(int $units): float {
    return round($units / CRYPTO_UNITS_PER_COIN, 8);
}

function get_user_crypto(int $userId): array {
    $conn = get_db_connection();
    $rates = get_all_rates_to_usd();

    $stmt = $conn->prepare("SELECT asset, name, units FROM crypto_holdings WHERE user_id = ? ORDER BY asset ASC");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $res = $stmt->get_result();

    $holdings = [];
    $totalUsdValue = 0.0;

    while ($row = $res->fetch_assoc()) {
        $units = (int) $row['units'];
        $rateUsd = (float) ($rates[$row['asset']] ?? 0.0);
        $usdValue = round(crypto_units_to_amount($units) * $rateUsd, 2);
        $totalUsdValue += $usdValue;

        $holdings[] = [
            'asset' => $row['asset'],
            'name' => $row['name'],
            'units' => $units,
            'amount' => crypto_units_to_amount($units),
            'rateUsd' => $rateUsd,
            'usdValue' => $usdValue,
        ];
    }
    $stmt->close();

    $fiatRates = [];
    foreach (['USD', 'GBP', 'EUR', 'CAD'] as $currency) {
        $fiatRates[$currency] = (float) ($rates[$currency] ?? 1.0);
    }

    return [
        'holdings' => $holdings,
        'totalUsdValue' => round($totalUsdValue, 2),
        'rates' => $fiatRates,
        'fiatCurrencies' => ['USD', 'GBP', 'EUR', 'CAD'],
    ];
}

function initialize_user_starter_crypto(int $userId): void {
    $conn = get_db_connection();

    // Simulation starter crypto: 0.005 BTC and 0.05 ETH.
    $starter = [
        ['BTC', 'Bitcoin', 500000],
        ['ETH', 'Ethereum', 5000000],
    ];

    $stmt = $conn->prepare("INSERT INTO crypto_holdings (user_id, asset, name, units) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)");
    foreach ($starter as $asset) {
        $stmt->bind_param("issi", $userId, $asset[0], $asset[1], $asset[2]);
        $stmt->execute();
    }
    $stmt->close();
}

/**
 * Convert a crypto holding into fiat cash.
 *
 * - deducts the asset units (locked FOR UPDATE)
 * - credits the user's fiat wallet atomically
 * - writes a transaction plus balanced ledger entries (crypto debit, fiat credit)
 *
 * Returns the conversion receipt; callers may follow up with transfer_send() to
 * pay the resulting cash to another user.
 */
function crypto_convert_to_cash(int $userId, string $asset, int $units, string $toCurrency, ?string $idempotencyKey = null): array {
    $idempotencyKey = $idempotencyKey ?: ('conv_' . $userId . '_' . uniqid('', true));
    $asset = strtoupper($asset);
    $toCurrency = strtoupper($toCurrency);

    if ($units <= 0) {
        throw new Exception('Crypto amount must be greater than zero');
    }
    if ($asset === $toCurrency) {
        throw new Exception('Cannot convert an asset into itself');
    }
    if (!validate_supported_currency($toCurrency)) {
        throw new Exception('Unsupported target currency');
    }

    $rates = get_all_rates_to_usd();
    $assetRate = (float) ($rates[$asset] ?? 0.0);
    $targetRate = (float) ($rates[$toCurrency] ?? 0.0);

    if ($assetRate <= 0) {
        throw new Exception("No exchange rate available for {$asset}");
    }
    if ($targetRate <= 0) {
        throw new Exception("No exchange rate available for {$toCurrency}");
    }

    $assetAmount = crypto_units_to_amount($units);
    $usdValue = $assetAmount * $assetRate;
    $cashAmount = round($usdValue / $targetRate, 2);
    $cashMinor = amount_to_minor($cashAmount);

    if ($cashMinor <= 0) {
        throw new Exception('Converted amount is too small');
    }

    $conn = get_db_connection();
    $conn->begin_transaction();

    try {
        $stmtHolding = $conn->prepare("SELECT id, units FROM crypto_holdings WHERE user_id = ? AND asset = ? LIMIT 1 FOR UPDATE");
        $stmtHolding->bind_param("is", $userId, $asset);
        $stmtHolding->execute();
        $holding = $stmtHolding->get_result()->fetch_assoc();
        $stmtHolding->close();

        if (!$holding) {
            throw new Exception("No {$asset} holding found");
        }
        if ((int) $holding['units'] < $units) {
            throw new Exception("Insufficient {$asset} balance");
        }

        $stmtDeduct = $conn->prepare("UPDATE crypto_holdings SET units = units - ? WHERE id = ?");
        $stmtDeduct->bind_param("ii", $units, $holding['id']);
        $stmtDeduct->execute();
        $stmtDeduct->close();

        $wallet = get_wallet_by_currency($userId, $toCurrency);
        if (!$wallet) {
            throw new Exception("{$toCurrency} wallet not found");
        }

        $stmtCredit = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE id = ?");
        $stmtCredit->bind_param("ii", $cashMinor, $wallet['internalId']);
        $stmtCredit->execute();
        $stmtCredit->close();

        $symbol = get_currency_symbol($toCurrency);
        $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
        $title = "Converted {$asset} to {$toCurrency}";
        $subtitle = number_format($assetAmount, 8) . " {$asset} → {$symbol}" . number_format($cashAmount, 2);
        $category = 'Crypto';
        $iconName = 'Coins';
        $type = 'exchange';
        $status = 'completed';
        $reference = 'CRY-' . $asset . $toCurrency . '-' . substr((string) time(), -6);

        $stmtTx = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, idempotency_key, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmtTx->bind_param("siisssssssssis", $txUid, $userId, $wallet['internalId'], $idempotencyKey, $title, $subtitle, $category, $iconName, $type, $status, $toCurrency, $symbol, $cashMinor, $reference);
        $stmtTx->execute();
        $txId = $stmtTx->insert_id;
        $stmtTx->close();

        // Crypto leg: wallet_id is NULL because the asset is not a fiat wallet.
        $descDebit = "Crypto conversion debit: {$asset} " . number_format($assetAmount, 8);
        $stmtDebit = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, NULL, 'debit', ?, ?, ?)");
        $stmtDebit->bind_param("iiss", $txId, $units, $asset, $descDebit);
        $stmtDebit->execute();
        $stmtDebit->close();

        $descCredit = "Crypto conversion credit: {$toCurrency} " . number_format($cashAmount, 2);
        $stmtCreditLedger = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, ?, 'credit', ?, ?, ?)");
        $stmtCreditLedger->bind_param("iiiss", $txId, $wallet['internalId'], $cashMinor, $toCurrency, $descCredit);
        $stmtCreditLedger->execute();
        $stmtCreditLedger->close();

        $conn->commit();

        create_notification(
            $userId,
            'account',
            'Crypto Converted to Cash',
            "Converted " . number_format($assetAmount, 8) . " {$asset} into {$symbol}" . number_format($cashAmount, 2) . " {$toCurrency}.",
            'Coins'
        );

        return [
            'conversion' => [
                'asset' => $asset,
                'assetAmount' => $assetAmount,
                'units' => $units,
                'rateUsd' => $assetRate,
                'usdValue' => round($usdValue, 2),
                'toCurrency' => $toCurrency,
                'cashAmount' => $cashAmount,
                'cashMinor' => $cashMinor,
                'symbol' => $symbol,
                'rate' => round($assetRate / $targetRate, 8),
            ],
            'wallet' => get_wallet_by_currency($userId, $toCurrency),
            'transaction_uid' => $txUid,
        ];
    } catch (Exception $e) {
        $conn->rollback();
        throw $e;
    }
}

/**
 * Buy crypto with fiat cash.
 *
 * Debits the user's fiat wallet and credits the matching crypto holding,
 * writing a balanced transaction + ledger entries.
 */
function crypto_buy(int $userId, string $asset, string $fromCurrency, float $fiatAmount, ?string $idempotencyKey = null): array {
    $idempotencyKey = $idempotencyKey ?: ('buy_' . $userId . '_' . uniqid('', true));
    $asset = strtoupper($asset);
    $fromCurrency = strtoupper($fromCurrency);

    if ($fiatAmount <= 0) {
        throw new Exception('Purchase amount must be greater than zero');
    }
    if (!validate_supported_currency($fromCurrency)) {
        throw new Exception('Unsupported source currency');
    }

    $rates = get_all_rates_to_usd();
    $assetRate = (float) ($rates[$asset] ?? 0.0);
    $sourceRate = (float) ($rates[$fromCurrency] ?? 0.0);

    if ($assetRate <= 0) {
        throw new Exception("No exchange rate available for {$asset}");
    }
    if ($sourceRate <= 0) {
        throw new Exception("No exchange rate available for {$fromCurrency}");
    }

    $fiatMinor = amount_to_minor($fiatAmount);
    $usdValue = ($fiatAmount * $sourceRate);
    $assetAmount = $usdValue / $assetRate;
    $units = crypto_amount_to_units($assetAmount);

    if ($units <= 0) {
        throw new Exception('Purchased amount is too small');
    }

    $conn = get_db_connection();
    $conn->begin_transaction();

    try {
        $wallet = get_wallet_by_currency($userId, $fromCurrency);
        if (!$wallet) {
            throw new Exception("{$fromCurrency} wallet not found");
        }

        // Lock wallet
        $stmtLock = $conn->prepare("SELECT balance_minor FROM wallets WHERE id = ? FOR UPDATE");
        $stmtLock->bind_param("i", $wallet['internalId']);
        $stmtLock->execute();
        $lockRes = $stmtLock->get_result()->fetch_assoc();
        $stmtLock->close();

        if ((int) $lockRes['balance_minor'] < $fiatMinor) {
            throw new Exception("Insufficient {$fromCurrency} balance");
        }

        $stmtDebit = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor - ? WHERE id = ?");
        $stmtDebit->bind_param("ii", $fiatMinor, $wallet['internalId']);
        $stmtDebit->execute();
        $stmtDebit->close();

        // Upsert holding
        $stmtUpsert = $conn->prepare("INSERT INTO crypto_holdings (user_id, asset, name, units) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE units = units + VALUES(units)");
        $name = $asset === 'BTC' ? 'Bitcoin' : ($asset === 'ETH' ? 'Ethereum' : $asset);
        $stmtUpsert->bind_param("issi", $userId, $asset, $name, $units);
        $stmtUpsert->execute();
        $stmtUpsert->close();

        $symbol = get_currency_symbol($fromCurrency);
        $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
        $title = "Bought {$asset} with {$fromCurrency}";
        $subtitle = number_format($assetAmount, 8) . " {$asset} ← {$symbol}" . number_format($fiatAmount, 2);
        $category = 'Crypto';
        $iconName = 'Coins';
        $type = 'exchange';
        $status = 'completed';
        $reference = 'BUY-' . $asset . $fromCurrency . '-' . substr((string) time(), -6);

        // bind_param() takes variables by reference, so the signed amount must
        // be stored in a variable first (an inline -$fiatMinor is a fatal Error).
        $signedFiatMinor = -$fiatMinor;

        $stmtTx = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, idempotency_key, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmtTx->bind_param("siisssssssssis", $txUid, $userId, $wallet['internalId'], $idempotencyKey, $title, $subtitle, $category, $iconName, $type, $status, $fromCurrency, $symbol, $signedFiatMinor, $reference);
        $stmtTx->execute();
        $txId = $stmtTx->insert_id;
        $stmtTx->close();

        $descDebit = "Crypto buy debit: {$fromCurrency} " . number_format($fiatAmount, 2);
        $stmtDebitLedger = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, ?, 'debit', ?, ?, ?)");
        $stmtDebitLedger->bind_param("iiiss", $txId, $wallet['internalId'], $fiatMinor, $fromCurrency, $descDebit);
        $stmtDebitLedger->execute();
        $stmtDebitLedger->close();

        $descCredit = "Crypto buy credit: {$asset} " . number_format($assetAmount, 8);
        $stmtCreditLedger = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, NULL, 'credit', ?, ?, ?)");
        $stmtCreditLedger->bind_param("iiss", $txId, $units, $asset, $descCredit);
        $stmtCreditLedger->execute();
        $stmtCreditLedger->close();

        // RevPoints: 12% of the purchase value, at 100 points = USD 1.
        credit_revpoints_for_purchase($userId, $fiatMinor, $fromCurrency, 'crypto_buy', $txUid);

        $conn->commit();

        create_notification(
            $userId,
            'account',
            'Crypto Purchased',
            "Bought " . number_format($assetAmount, 8) . " {$asset} for {$symbol}" . number_format($fiatAmount, 2) . " {$fromCurrency}.",
            'Coins'
        );

        return [
            'purchase' => [
                'asset' => $asset,
                'assetAmount' => $assetAmount,
                'units' => $units,
                'rateUsd' => $assetRate,
                'fromCurrency' => $fromCurrency,
                'fiatAmount' => $fiatAmount,
                'fiatMinor' => $fiatMinor,
            ],
            'wallet' => get_wallet_by_currency($userId, $fromCurrency),
            'transaction_uid' => $txUid,
        ];
    } catch (Exception $e) {
        $conn->rollback();
        throw $e;
    }
}

/**
 * Send crypto to another user (by revtag) or to an external address.
 */
function crypto_send(int $userId, string $asset, int $units, string $destinationType, string $destination, ?string $idempotencyKey = null): array {
    $idempotencyKey = $idempotencyKey ?: ('snd_' . $userId . '_' . uniqid('', true));
    $asset = strtoupper($asset);
    $destinationType = strtolower($destinationType);

    if ($units <= 0) {
        throw new Exception('Crypto amount must be greater than zero');
    }
    if (!in_array($destinationType, ['tag', 'address'], true)) {
        throw new Exception('Invalid destination type');
    }
    $destination = trim($destination);
    if ($destination === '') {
        throw new Exception('Destination is required');
    }

    $conn = get_db_connection();
    $conn->begin_transaction();

    try {
        $stmtHolding = $conn->prepare("SELECT id, units FROM crypto_holdings WHERE user_id = ? AND asset = ? LIMIT 1 FOR UPDATE");
        $stmtHolding->bind_param("is", $userId, $asset);
        $stmtHolding->execute();
        $holding = $stmtHolding->get_result()->fetch_assoc();
        $stmtHolding->close();

        if (!$holding) {
            throw new Exception("No {$asset} holding found");
        }
        if ((int) $holding['units'] < $units) {
            throw new Exception("Insufficient {$asset} balance");
        }

        $stmtDeduct = $conn->prepare("UPDATE crypto_holdings SET units = units - ? WHERE id = ?");
        $stmtDeduct->bind_param("ii", $units, $holding['id']);
        $stmtDeduct->execute();
        $stmtDeduct->close();

        $assetAmount = crypto_units_to_amount($units);
        $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
        $title = "Sent {$asset}";
        $subtitle = number_format($assetAmount, 8) . " {$asset} → " . $destination;
        $category = 'Crypto';
        $iconName = 'Send';
        // transactions.type ENUM is debit/credit/exchange/fee; a crypto send
        // leaves the wallet, so it is a debit.
        $type = 'debit';
        $status = ($destinationType === 'tag') ? 'pending' : 'completed';
        $reference = 'SND-' . $asset . '-' . substr((string) time(), -6);

        $recipientUserId = null;
        if ($destinationType === 'tag') {
            $destNorm = ltrim(trim($destination), '@');
            $destWithAt = '@' . $destNorm;
            $stmtUser = $conn->prepare("SELECT id FROM users WHERE revtag = ? OR revtag = ? OR email = ? OR name = ? LIMIT 1");
            $stmtUser->bind_param("ssss", $destination, $destWithAt, $destination, $destination);
            $stmtUser->execute();
            $recipient = $stmtUser->get_result()->fetch_assoc();
            $stmtUser->close();
            if (!$recipient) {
                throw new Exception('Recipient tag not found');
            }
            $recipientUserId = (int) $recipient['id'];
            if ($recipientUserId === $userId) {
                throw new Exception('Cannot send to yourself');
            }

            // Credit is deferred until an admin approves the transfer. Only the
            // sender's holding is deducted now.
        }

        // Use a null wallet (crypto asset) for sender ledger debit
        $stmtTx = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, idempotency_key, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference, counterparty_name) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        // amount_minor stored as units (integer) for crypto ledger consistency
        $stmtTx->bind_param("sissssssssisss", $txUid, $userId, $idempotencyKey, $title, $subtitle, $category, $iconName, $type, $status, $asset, $asset, $units, $reference, $destination);
        $stmtTx->execute();
        $txId = $stmtTx->insert_id;
        $stmtTx->close();

        $descDebit = "Crypto send debit: {$asset} " . number_format($assetAmount, 8);
        $stmtDebitLedger = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, NULL, 'debit', ?, ?, ?)");
        $stmtDebitLedger->bind_param("iiss", $txId, $units, $asset, $descDebit);
        $stmtDebitLedger->execute();
        $stmtDebitLedger->close();

        if ($recipientUserId !== null) {
            $recipientTxUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
            $rTitle = "Received {$asset}";
            $rSubtitle = number_format($assetAmount, 8) . " {$asset} ← " . ($destinationType === 'tag' ? $destination : 'external');
            $stmtRTx = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference, counterparty_name) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $stmtRTx->bind_param("sissssssssiss", $recipientTxUid, $recipientUserId, $rTitle, $rSubtitle, $category, $iconName, 'credit', $status, $asset, $asset, $units, $reference, $destination);
            $stmtRTx->execute();
            $recipientTxId = $stmtRTx->insert_id;
            $stmtRTx->close();

            // Credit ledger entry is deferred until admin approval.
        }

        // Record tag transfers as pending admin approval.
        if ($destinationType === 'tag' && isset($recipientTxUid) && $recipientUserId !== null) {
            $conn->query("CREATE TABLE IF NOT EXISTS `pending_transfers` (
                `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                `transfer_uid` VARCHAR(64) NOT NULL UNIQUE,
                `sender_user_id` INT UNSIGNED NOT NULL,
                `recipient_user_id` INT UNSIGNED NOT NULL,
                `is_crypto` TINYINT(1) NOT NULL DEFAULT 0,
                `asset` VARCHAR(8) NOT NULL,
                `amount_minor` BIGINT NOT NULL,
                `sender_tx_uid` VARCHAR(64) NOT NULL,
                `recipient_tx_uid` VARCHAR(64) NOT NULL,
                `status` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
                `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
                `decided_at` DATETIME DEFAULT NULL,
                `admin_id` INT UNSIGNED DEFAULT NULL,
                INDEX `idx_pt_status` (`status`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
            $transferUid = 'pt_' . time() . '_' . bin2hex(random_bytes(3));
            $stmtPT = $conn->prepare("INSERT INTO pending_transfers (transfer_uid, sender_user_id, recipient_user_id, is_crypto, asset, amount_minor, sender_tx_uid, recipient_tx_uid, status) VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'pending')");
            $stmtPT->bind_param("siisiss", $transferUid, $userId, $recipientUserId, $asset, $units, $txUid, $recipientTxUid);
            $stmtPT->execute();
            $stmtPT->close();
        }

        $conn->commit();

        create_notification(
            $userId,
            'transfer',
            'Crypto Sent (pending approval)',
            "Sent " . number_format($assetAmount, 8) . " {$asset} to {$destination}.",
            'Send'
        );
        if ($recipientUserId !== null) {
            create_notification(
                $recipientUserId,
                'transfer',
                'Crypto Received',
                "Received " . number_format($assetAmount, 8) . " {$asset}.",
                'ArrowDownLeft'
            );
        }

        return [
            'send' => [
                'asset' => $asset,
                'amount' => $assetAmount,
                'units' => $units,
                'destinationType' => $destinationType,
                'destination' => $destination,
                'recipientUserId' => $recipientUserId,
            ],
            'transaction_uid' => $txUid,
        ];
    } catch (Exception $e) {
        $conn->rollback();
        throw $e;
    }
}

function get_user_by_revtag(string $tag): ?array {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT id, user_uid, name, revtag FROM users WHERE revtag = ? LIMIT 1");
    $stmt->bind_param("s", $tag);
    $stmt->execute();
    $res = $stmt->get_result();
    $row = $res->fetch_assoc();
    $stmt->close();
    if (!$row) return null;
    return $row;
}
