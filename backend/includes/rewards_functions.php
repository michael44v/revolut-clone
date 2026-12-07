<?php
/**
 * RevPoints earning rules.
 *
 * 100 points = USD 1.00, and every purchase earns 12% of its USD value in
 * points (so a $10 purchase earns 120 points, worth $1.20).
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/wallet_functions.php';

define('REVPOINTS_PER_USD', 100);
define('REVPOINTS_PURCHASE_RATE', 0.12);

function revpoints_for_amount(int $amountMinor, string $currency): int {
    $currency = strtoupper($currency);
    $rates = get_all_rates_to_usd();
    $rate = (float) ($rates[$currency] ?? 0);
    if ($rate <= 0) {
        return 0;
    }

    $usdValue = minor_to_amount(abs($amountMinor)) * $rate;
    return (int) floor($usdValue * REVPOINTS_PER_USD * REVPOINTS_PURCHASE_RATE);
}

/**
 * Credit the points a purchase earned. Must be called inside the caller's
 * transaction when the purchase is atomic; the statements below join it.
 */
function credit_revpoints_for_purchase(int $userId, int $amountMinor, string $currency, string $sourceType, ?string $sourceId = null): int {
    $points = revpoints_for_amount($amountMinor, $currency);
    if ($points <= 0) {
        return 0;
    }

    $conn = get_db_connection();

    $stmt = $conn->prepare("INSERT INTO rewards (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id = user_id");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $stmt->close();

    $stmt = $conn->prepare("UPDATE rewards SET points_balance = points_balance + ? WHERE user_id = ?");
    $stmt->bind_param("ii", $points, $userId);
    $stmt->execute();
    $stmt->close();

    $uid = 'cb_' . bin2hex(random_bytes(8));
    $cashMinor = 0;
    $status = 'posted';
    $stmt = $conn->prepare("INSERT INTO cashback_transactions (cashback_uid, user_id, source_type, source_id, points_earned, cashback_minor, currency, status) VALUES (?, ?, ?, ?, ?, ?, 'USD', ?)");
    $stmt->bind_param("sississ", $uid, $userId, $sourceType, $sourceId, $points, $cashMinor, $status);
    $stmt->execute();
    $stmt->close();

    return $points;
}
