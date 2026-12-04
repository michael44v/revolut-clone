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
$fromCurrency = strtoupper(trim($input['fromCurrency'] ?? 'USD'));
$amount = (float) ($input['amount'] ?? 0);
$idempotencyKey = $input['idempotencyKey'] ?? null;
if ($idempotencyKey === null || $idempotencyKey === '') {
    $idempotencyKey = 'buy_' . (int) $user['id'] . '_' . uniqid('', true);
}

if ($asset === '' || $amount <= 0) {
    json_error('asset and a positive amount are required', 400);
}

try {
    $result = crypto_buy((int) $user['id'], $asset, $fromCurrency, $amount, $idempotencyKey);
    json_success('Crypto purchased', $result);
} catch (Throwable $e) {
    // Throwable (not just Exception) so an unexpected PHP Error still returns
    // JSON instead of an empty 500 body the app can only report as unknown.
    json_error($e->getMessage(), 400);
}
