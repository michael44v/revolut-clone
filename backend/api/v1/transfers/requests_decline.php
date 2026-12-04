<?php
/**
 * POST /api/v1/transfers/requests/decline
 * Body: { requestUid }
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/notification_functions.php';

$user = require_authenticated_user();

$input = get_json_input();
$requestUid = sanitize_string($input['requestUid'] ?? ($input['request_uid'] ?? ''));

if ($requestUid === '') {
    json_error('requestUid is required', 400);
}

$conn = get_db_connection();

$stmt = $conn->prepare("SELECT tr.*, u.revtag AS requester_tag, u.name AS requester_name FROM transfer_requests tr JOIN users u ON u.id = tr.requester_id WHERE tr.request_uid = ? LIMIT 1");
$stmt->bind_param("s", $requestUid);
$stmt->execute();
$req = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$req) {
    json_error('Request not found', 404);
}
if ($req['status'] !== 'pending') {
    json_error('Request is no longer pending', 400);
}

$isPayer = ((int) ($req['payer_id'] ?? 0) === (int) $user['id']);
if (!$isPayer) {
    $idents = [$user['revtag'], ltrim($user['revtag'], '@'), $user['email'], $user['name']];
    if (!in_array($req['payer_identifier'], $idents, true)) {
        json_error('You are not the payer for this request', 403);
    }
}

$stmtUp = $conn->prepare("UPDATE transfer_requests SET status = 'rejected', updated_at = NOW() WHERE request_uid = ?");
$stmtUp->bind_param("s", $requestUid);
$stmtUp->execute();
$stmtUp->close();

$reference = 'REQ-' . substr($requestUid, -6);
$stmtTx = $conn->prepare("UPDATE transactions SET status = 'declined' WHERE user_id = ? AND reference = ?");
$stmtTx->bind_param("is", $req['requester_id'], $reference);
$stmtTx->execute();
$stmtTx->close();

create_notification((int) $req['requester_id'], 'transfer', 'Request Declined', "Your payment request was declined.", 'X');

json_success('Request declined', ['request_uid' => $requestUid]);
