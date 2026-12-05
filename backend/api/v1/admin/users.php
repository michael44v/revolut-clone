<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/user_status.php';

$user = require_admin_user();
$conn = get_db_connection();

// Creates the status columns on first use if the migration has not run yet.
ensure_user_status_columns($conn);

$stmt = $conn->prepare("SELECT id, user_uid, name, email, phone, revtag, kyc_status, tier, status, suspended_reason, suspended_at, kyc_document_type, kyc_document_front_url, kyc_document_back_url, kyc_selfie_url, kyc_document_url, is_demo, is_admin, created_at FROM users ORDER BY id DESC LIMIT 200");
$stmt->execute();
$res = $stmt->get_result();

$users = [];
while ($row = $res->fetch_assoc()) {
    $uid = (int) $row['id'];
    $wStmt = $conn->prepare("SELECT currency, balance_minor, status FROM wallets WHERE user_id = ? ORDER BY currency ASC");
    $wStmt->bind_param('i', $uid);
    $wStmt->execute();
    $wRes = $wStmt->get_result();
    $wallets = [];
    while ($w = $wRes->fetch_assoc()) {
        $wallets[] = $w;
    }
    $wStmt->close();
    $row['wallets'] = $wallets;
    $users[] = $row;
}
$stmt->close();

json_success('Users retrieved', ['users' => $users, 'count' => count($users)]);
