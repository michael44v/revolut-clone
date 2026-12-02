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
    foreach (['USD', 'GBP', 'EUR', 'NGN'] as $currency) {
        $fiatRates[$currency] = (float) ($rates[$currency] ?? 1.0);
    }

    return [
        'holdings' => $holdings,
        'totalUsdValue' => round($totalUsdValue, 2),
        'rates' => $fiatRates,
        'fiatCurrencies' => ['USD', 'GBP', 'EUR', 'NGN'],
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
