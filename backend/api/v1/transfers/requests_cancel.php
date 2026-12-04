<?php
/**
 * POST /api/v1/transfers/requests/cancel
 * Body: { requestUid }
 *
 * Only the user who created the request may cancel it, and only while pending.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/notification_functions.php';
require_once __DIR__ . '/../../../includes/wallet_functions.php';

$user = require_authenticated_user();

$input = get_json_input();
$requestUid = sanitize_string($input['requestUid'] ?? ($input['request_uid'] ?? ''));

if ($requestUid === '') {
    json_error('requestUid is required', 400);
}

$conn = get_db_connection();

$stmt = $conn->prepare("SELECT tr.* FROM transfer_requests tr WHERE tr.request_uid = ? LIMIT 1");
$stmt->bind_param("s", $requestUid);
$stmt->execute();
$req = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$req) {
    json_error('Request not found', 404);
}
if ((int) $req['requester_id'] !== (int) $user['id']) {
    json_error('You can only cancel requests you created', 403);
}
if ($req['status'] !== 'pending') {
    json_error('Request is no longer pending', 400);
}

// 'cancelled' only exists after migration 2026_12_08_request_cancel.sql.
// Older schemas would reject it, so fall back to the equivalent terminal
// state 'expired' instead of failing the cancellation.
$column = $conn->query("SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transfer_requests' AND COLUMN_NAME = 'status'")->fetch_assoc();
$statusType = strtolower((string) ($column['COLUMN_TYPE'] ?? ''));
$cancelStatus = strpos($statusType, "'cancelled'") !== false ? 'cancelled' : 'expired';

$stmtUp = $conn->prepare("UPDATE transfer_requests SET status = ?, updated_at = NOW() WHERE request_uid = ?");
$stmtUp->bind_param("ss", $cancelStatus, $requestUid);
$stmtUp->execute();
$stmtUp->close();

// Keep the pending ledger entry in sync with the cancelled request.
$reference = 'REQ-' . substr($requestUid, -6);
$stmtTx = $conn->prepare("UPDATE transactions SET status = 'cancelled' WHERE user_id = ? AND reference = ?");
$stmtTx->bind_param("is", $user['id'], $reference);
$stmtTx->execute();
$stmtTx->close();

if (!empty($req['payer_id'])) {
    $symbol = get_currency_symbol($req['currency']);
    create_notification(
        (int) $req['payer_id'],
        'transfer',
        'Payment Request Cancelled',
        $user['name'] . ' cancelled a payment request of ' . $symbol . number_format(minor_to_amount((int) $req['amount_minor']), 2) . '.',
        'X'
    );
}

json_success('Payment request cancelled', ['request_uid' => $requestUid, 'status' => $cancelStatus]);
