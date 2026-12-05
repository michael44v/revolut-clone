<?php
/**
 * POST /api/v1/admin/transaction/reverse
 * Body: { transactionId (uid or numeric id), note? }
 * Reverses a completed transaction and writes a visible reversal entry.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/admin_functions.php';

$admin = require_admin_user();
$input = get_json_input();

$transactionId = trim((string) ($input['transactionId'] ?? $input['transaction_uid'] ?? $input['id'] ?? ''));
$note = (string) ($input['note'] ?? '');

if ($transactionId === '') {
    json_error('transactionId is required', 400);
}

try {
    $result = admin_reverse_transaction((int) $admin['id'], $transactionId, $note);
    json_success('Transaction reversed', $result);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}
