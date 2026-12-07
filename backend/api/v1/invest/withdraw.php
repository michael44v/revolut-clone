<?php
/**
 * POST /api/v1/invest/withdraw
 *   { currency, amount, pin }
 *
 * Moves money from the investing pot back into a currency wallet.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/investment_functions.php';

$user = require_authenticated_user();
$input = get_json_input();

$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));
$amount = (float) ($input['amount'] ?? 0);
$pin = isset($input['pin']) ? sanitize_string($input['pin']) : null;

if ($amount <= 0) {
    json_error('Enter an amount greater than zero', 400);
}

try {
    $result = investment_withdraw((int) $user['id'], $currency, amount_to_minor($amount), $pin);
    json_success('Withdrawal from investing complete', $result);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}
