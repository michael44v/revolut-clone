<?php
/**
 * POST /api/v1/crypto/convert.php
 *
 * Body:
 * {
 *   "asset": "BTC",
 *   "amount": 0.005,          // in asset units (coins), not fiat
 *   "toCurrency": "USD",
 *   "recipient": "@sarahj",    // optional: send the cash to another user
 *   "reference": "Cash out"
 * }
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/crypto_functions.php';
require_once __DIR__ . '/../../../includes/transaction_functions.php';

$user = require_authenticated_user();
$input = get_json_input();

$asset = strtoupper(sanitize_string($input['asset'] ?? ''));
$amount = validate_positive_amount($input['amount'] ?? 0);
$toCurrency = strtoupper(sanitize_string($input['toCurrency'] ?? ''));
$recipient = sanitize_string($input['recipient'] ?? ($input['recipientName'] ?? ''));
$reference = sanitize_string($input['reference'] ?? '');
$idempotencyKey = $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? ($input['idempotencyKey'] ?? null);
if ($idempotencyKey === null || $idempotencyKey === '') {
    $idempotencyKey = 'conv_' . (int) $user['id'] . '_' . uniqid('', true);
}

if (!$asset || !$amount || !validate_supported_currency($toCurrency)) {
    json_error('Valid asset, amount and target currency (USD, GBP, EUR) required', 400);
}

$units = crypto_amount_to_units($amount);
if ($units <= 0) {
    json_error('Amount is too small to convert', 400);
}

try {
    $res = crypto_convert_to_cash((int) $user['id'], $asset, $units, $toCurrency, $idempotencyKey);
    $conversion = $res['conversion'];

    $message = 'Converted ' . number_format($conversion['assetAmount'], 8) . " {$asset} to "
        . $conversion['symbol'] . number_format($conversion['cashAmount'], 2) . " {$toCurrency}";

    if ($recipient !== '') {
        $transfer = transfer_send(
            (int) $user['id'],
            $recipient,
            $conversion['cashMinor'],
            $toCurrency,
            $reference !== '' ? $reference : 'Crypto cash-out',
            $idempotencyKey ? $idempotencyKey . '_send' : null
        );

        $res['transfer'] = [
            'transaction_uid' => $transfer['transaction_uid'],
            'wallet' => $transfer['wallet'],
        ];
        $message .= " and sent it to {$recipient}";
    }

    json_success($message, $res);
} catch (Exception $e) {
    json_error($e->getMessage(), 400);
}
