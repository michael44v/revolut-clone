<?php
/**
 * POST /api/v1/admin/deposit/decide
 * Body: { depositId, decision: "approve"|"reject", note? }
 * Approval credits the amount to the user's USD wallet.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/deposit_functions.php';

$admin = require_admin_user();
$input = get_json_input();

$depositRef = (string) ($input['depositId'] ?? $input['deposit_uid'] ?? '');
$decision = (string) ($input['decision'] ?? '');
$note = (string) ($input['note'] ?? '');
$source = (string) ($input['source'] ?? $input['from'] ?? $input['counterparty'] ?? '');

try {
    $result = admin_decide_crypto_deposit((int) $admin['id'], $depositRef, $decision, $note, $source);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}

json_success(
    $result['status'] === 'approved' ? 'Deposit approved and credited' : 'Deposit rejected',
    $result
);
