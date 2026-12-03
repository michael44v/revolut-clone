<?php
/**
 * POST /api/v1/transfers/send.php
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/transaction_functions.php';
require_once __DIR__ . '/../../../includes/pin_functions.php';

$user = require_authenticated_user();
$input = get_json_input();

if (($user['kyc_status'] ?? '') !== 'verified') {
    json_error('KYC verification required to transfer money', 403, ['needsKyc' => true]);
}

$recipient = sanitize_string($input['recipientName'] ?? ($input['recipient'] ?? ''));
$amount = validate_positive_amount($input['amount'] ?? 0);
$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));
$reference = sanitize_string($input['reference'] ?? 'Personal Transfer');
$idempotencyKey = $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? ($input['idempotencyKey'] ?? null);

if (!$recipient || !$amount || !validate_supported_currency($currency)) {
    json_error('Valid recipient, amount and supported currency required', 400);
}

$amountMinor = amount_to_minor($amount);

// Transaction PIN is mandatory for transfers.
if (!user_has_pin((int) $user['id'])) {
    json_error('Set up a transaction PIN first', 401, ['needsPinSetup' => true]);
}
if (user_has_pin((int) $user['id'])) {
    $pin = trim($input['pin'] ?? '');
    if ($pin === '') {
        json_error('Transaction PIN required', 401, ['needsPin' => true]);
    }
    if (!verify_user_pin((int) $user['id'], $pin)) {
        json_error('Invalid transaction PIN', 401, ['needsPin' => true]);
    }
} else {
    // No PIN set yet: prompt the client to set one up.
    // (We don't block here; client should call auth/pin/setup first.)
}

// Optional 2FA gating: when enabled and the session is older than 10 minutes,
// require and verify a TOTP code before executing the transfer.
if (user_requires_2fa((int) $user['id'])) {
    $totpCode = trim($input['totpCode'] ?? ($input['code'] ?? ''));
    if ($totpCode === '') {
        json_error('2FA code required', 401, ['requires2fa' => true]);
    }
    if (!verify_user_totp_code((int) $user['id'], $totpCode)) {
        json_error('Invalid 2FA code', 401, ['requires2fa' => true]);
    }
    update_last_auth_at((int) $user['id']);
}

try {
    $res = transfer_send((int) $user['id'], $recipient, $amountMinor, $currency, $reference, $idempotencyKey);
    json_success('Transfer executed successfully', [
        'transaction_uid' => $res['transaction_uid'],
        'wallet' => $res['wallet']
    ]);
} catch (Exception $e) {
    json_error($e->getMessage(), 400);
}
