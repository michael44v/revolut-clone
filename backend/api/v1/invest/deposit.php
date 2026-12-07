<?php
/**
 * POST /api/v1/invest/deposit
 *   { currency, amount }
 *
 * Moves money from one of the user's currency wallets into the investing pot.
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

if ($amount <= 0) {
    json_error('Enter an amount greater than zero', 400);
}

try {
    $result = investment_deposit((int) $user['id'], $currency, amount_to_minor($amount));
    json_success('Investing account funded', $result);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}
