<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/crypto_functions.php';

$user = require_authenticated_user();
$input = get_json_input();

$asset = strtoupper(trim($input['asset'] ?? ''));
$amount = (float) ($input['amount'] ?? 0);
$destinationType = strtolower(trim($input['destinationType'] ?? 'tag'));
$destination = trim($input['destination'] ?? '');
$idempotencyKey = $input['idempotencyKey'] ?? null;

if ($asset === '' || $amount <= 0 || $destination === '') {
    json_error('asset, a positive amount and a destination are required', 400);
}

$units = crypto_amount_to_units($amount);

try {
    $result = crypto_send((int) $user['id'], $asset, $units, $destinationType, $destination, $idempotencyKey);
    json_success('Crypto sent', $result);
} catch (Exception $e) {
    json_error($e->getMessage(), 400);
}
