<?php
/**
 * POST /api/v1/transfers/requests/accept
 * Body: { requestUid, pin }
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/pin_functions.php';
require_once __DIR__ . '/../../../includes/transaction_functions.php';
require_once __DIR__ . '/../../../includes/notification_functions.php';
require_once __DIR__ . '/../../../includes/wallet_functions.php';

$user = require_authenticated_user();

if (($user['kyc_status'] ?? '') !== 'verified') {
    json_error('KYC verification required to approve payment requests', 403, ['needsKyc' => true]);
}

$input = get_json_input();
$requestUid = sanitize_string($input['requestUid'] ?? ($input['request_uid'] ?? ''));
$pin = trim($input['pin'] ?? '');

if ($requestUid === '') {
    json_error('requestUid is required', 400);
}

if (!user_has_pin((int) $user['id'])) {
    json_error('Set up a transaction PIN first', 401, ['needsPinSetup' => true]);
}
if ($pin === '') {
    json_error('Transaction PIN required', 401, ['needsPin' => true]);
}
if (!verify_user_pin((int) $user['id'], $pin)) {
    json_error('Invalid transaction PIN', 401, ['needsPin' => true]);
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

// Ensure current user is the payer
$isPayer = ((int) ($req['payer_id'] ?? 0) === (int) $user['id']);
if (!$isPayer) {
    $idents = [$user['revtag'], ltrim($user['revtag'], '@'), $user['email'], $user['name']];
    if (!in_array($req['payer_identifier'], $idents, true)) {
        json_error('You are not the payer for this request', 403);
    }
}

$amountMinor = (int) $req['amount_minor'];
$currency = strtoupper($req['currency']);
$reference = $req['note'] ?: 'Payment Request';
$recipientIdentifier = $req['requester_tag'] ?: $req['requester_name'];

try {
    $res = transfer_send((int) $user['id'], $recipientIdentifier, $amountMinor, $currency, $reference, 'req_' . $requestUid);
    $stmtUp = $conn->prepare("UPDATE transfer_requests SET status = 'accepted', updated_at = NOW() WHERE request_uid = ?");
    $stmtUp->bind_param("s", $requestUid);
    $stmtUp->execute();
    $stmtUp->close();

    $requestRef = 'REQ-' . substr($requestUid, -6);
    $stmtTx = $conn->prepare("UPDATE transactions SET status = 'completed' WHERE user_id = ? AND reference = ?");
    $stmtTx->bind_param("is", $req['requester_id'], $requestRef);
    $stmtTx->execute();
    $stmtTx->close();

    create_notification((int) $req['requester_id'], 'transfer', 'Request Approved', "Your payment request of " . get_currency_symbol($currency) . number_format(minor_to_amount($amountMinor), 2) . " was approved.", 'Check');

    json_success('Request approved', [
        'transaction_uid' => $res['transaction_uid'],
        'wallet' => $res['wallet'],
    ]);
} catch (Exception $e) {
    json_error($e->getMessage(), 400);
}
