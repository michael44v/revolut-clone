<?php
/**
 * POST /api/v1/admin/wallet/adjust
 * Body: { userId, currency, amount, direction: "credit"|"debit", note? }
 * Adds or deducts fiat funds on a user's wallet with a ledger entry.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/admin_functions.php';

$admin = require_admin_user();
$input = get_json_input();

$userId = (int) ($input['userId'] ?? $input['user_id'] ?? 0);
$currency = strtoupper(trim((string) ($input['currency'] ?? 'USD')));
$direction = strtolower(trim((string) ($input['direction'] ?? 'credit')));
$note = (string) ($input['note'] ?? '');
$source = (string) ($input['source'] ?? $input['from'] ?? $input['counterparty'] ?? '');
$amount = validate_positive_amount($input['amount'] ?? 0);

if ($userId <= 0) {
    json_error('userId is required', 400);
}
if (!$amount) {
    json_error('A positive amount is required', 400);
}

try {
    $result = admin_adjust_wallet((int) $admin['id'], $userId, $currency, amount_to_minor((float) $amount), $direction, $note, $source);
    json_success(
        $direction === 'debit' ? 'Funds deducted' : 'Funds Deposited',
        $result
    );
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}
