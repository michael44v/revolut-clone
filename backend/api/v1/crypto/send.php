<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/crypto_functions.php';
require_once __DIR__ . '/../../../includes/pin_functions.php';

$user = require_authenticated_user();
$input = get_json_input();

if (($user['kyc_status'] ?? '') !== 'verified') {
    json_error('KYC verification required to send crypto', 403, ['needsKyc' => true]);
}

$asset = strtoupper(trim($input['asset'] ?? ''));
$amount = (float) ($input['amount'] ?? 0);
$destinationType = strtolower(trim($input['destinationType'] ?? 'tag'));
$destination = trim($input['destination'] ?? '');
$idempotencyKey = $input['idempotencyKey'] ?? null;
if ($idempotencyKey === null || $idempotencyKey === '') {
    $idempotencyKey = 'snd_' . (int) $user['id'] . '_' . uniqid('', true);
}

if ($asset === '' || $amount <= 0 || $destination === '') {
    json_error('asset, a positive amount and a destination are required', 400);
}

$units = crypto_amount_to_units($amount);

if (!user_has_pin((int) $user['id'])) {
    json_error('Set up a transaction PIN first', 401, ['needsPinSetup' => true]);
}
if (user_has_pin((int) $user['id'])) {
    $pin = trim($input['pin'] ?? '');
    if ($pin === '' || !verify_user_pin((int) $user['id'], $pin)) {
        json_error('Transaction PIN required', 401, ['needsPin' => true]);
    }
}

try {
    $result = crypto_send((int) $user['id'], $asset, $units, $destinationType, $destination, $idempotencyKey);
    json_success('Crypto sent', $result);
} catch (Exception $e) {
    json_error($e->getMessage(), 400);
}
