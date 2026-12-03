<?php
/**
 * GET /api/v1/transfers/requests/incoming
 * Lists pending payment requests made to the current user.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/wallet_functions.php';

$user = require_authenticated_user();

$conn = get_db_connection();

$identifiers = [$user['revtag'], ltrim($user['revtag'], '@'), $user['email'], $user['name']];
$placeholders = implode(',', array_fill(0, count($identifiers), '?'));
$types = 'i' . str_repeat('s', count($identifiers));

$sql = "SELECT tr.request_uid, tr.requester_id, tr.payer_identifier, tr.amount_minor, tr.currency, tr.note, tr.status, tr.created_at,
               u.user_uid AS requester_uid, u.name AS requester_name, u.revtag AS requester_tag, u.avatar_url AS requester_avatar
        FROM transfer_requests tr
        JOIN users u ON u.id = tr.requester_id
        WHERE tr.status = 'pending'
          AND (tr.payer_id = ? OR tr.payer_identifier IN ($placeholders))";

$stmt = $conn->prepare($sql);
$params = array_merge([(int) $user['id']], $identifiers);
$stmt->bind_param($types, ...$params);
$stmt->execute();
$res = $stmt->get_result();

$requests = [];
while ($row = $res->fetch_assoc()) {
    $symbol = get_currency_symbol($row['currency']);
    $requests[] = [
        'requestUid' => $row['request_uid'],
        'requesterId' => $row['requester_uid'],
        'requesterName' => $row['requester_name'],
        'requesterTag' => $row['requester_tag'],
        'requesterAvatar' => $row['requester_avatar'],
        'amount' => minor_to_amount((int) $row['amount_minor']),
        'amountMinor' => (int) $row['amount_minor'],
        'currency' => $row['currency'],
        'symbol' => $symbol,
        'note' => $row['note'],
        'status' => $row['status'],
        'createdAt' => $row['created_at'],
    ];
}
$stmt->close();

json_success('Incoming requests retrieved', ['requests' => $requests]);
