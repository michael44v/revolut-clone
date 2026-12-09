<?php
/**
 * POST /api/v1/crypto/deposit/submit
 * Body: { asset: "BTC"|"ETH"|"USDT", amount: 100.00, txHash: "..." }
 * Stores a pending deposit request for admin review.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/deposit_functions.php';

$user = require_authenticated_user();
$input = get_json_input();

$asset = (string) ($input['asset'] ?? '');
$amount = $input['amount'] ?? 0;
$txHash = (string) ($input['txHash'] ?? $input['tx_hash'] ?? '');

try {
    $deposit = crypto_deposit_create((int) $user['id'], $asset, $amount, $txHash);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}

json_success('Deposit sent for review', ['deposit' => $deposit]);
