<?php
/**
 * GET /api/v1/transfers/requests/outgoing
 * Lists pending payment requests created by the current user.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/wallet_functions.php';

$user = require_authenticated_user();

$conn = get_db_connection();

$stmt = $conn->prepare(
    "SELECT tr.request_uid, tr.payer_id, tr.payer_identifier, tr.amount_minor, tr.currency, tr.note, tr.status, tr.created_at,
            u.name AS payer_name, u.revtag AS payer_tag, u.avatar_url AS payer_avatar
     FROM transfer_requests tr
     LEFT JOIN users u ON u.id = tr.payer_id
     WHERE tr.requester_id = ? AND tr.status = 'pending'
     ORDER BY tr.created_at DESC"
);
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$res = $stmt->get_result();

$requests = [];
while ($row = $res->fetch_assoc()) {
    $requests[] = [
        'requestUid' => $row['request_uid'],
        'payerName' => $row['payer_name'] ?: ltrim((string) $row['payer_identifier'], '@'),
        'payerTag' => $row['payer_tag'] ?: $row['payer_identifier'],
        'payerAvatar' => $row['payer_avatar'],
        'amount' => minor_to_amount((int) $row['amount_minor']),
        'amountMinor' => (int) $row['amount_minor'],
        'currency' => $row['currency'],
        'symbol' => get_currency_symbol($row['currency']),
        'note' => $row['note'],
        'status' => $row['status'],
        'createdAt' => $row['created_at'],
    ];
}
$stmt->close();

json_success('Outgoing requests retrieved', ['requests' => $requests]);
