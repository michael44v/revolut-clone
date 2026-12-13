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

// Server-side paging and search. Params: page, perPage (max 100), q.
$page = max(1, (int) ($_GET['page'] ?? 1));
$perPage = (int) ($_GET['perPage'] ?? 25);
$perPage = max(5, min(100, $perPage));
$q = trim((string) ($_GET['q'] ?? ''));
$offset = ($page - 1) * $perPage;

$where = '';
$types = '';
$params = [];
if ($q !== '') {
    $like = '%' . $q . '%';
    $where = " WHERE (name LIKE ? OR email LIKE ? OR phone LIKE ? OR revtag LIKE ?)";
    $types = 'ssss';
    $params = [$like, $like, $like, $like];
}

$countStmt = $conn->prepare("SELECT COUNT(*) AS c FROM users" . $where);
if ($types !== '') {
    $countStmt->bind_param($types, ...$params);
}
$countStmt->execute();
$total = (int) $countStmt->get_result()->fetch_assoc()['c'];
$countStmt->close();

$sql = "SELECT id, user_uid, name, email, phone, revtag, kyc_status, tier, status, suspended_reason, suspended_at, kyc_document_type, kyc_document_front_url, kyc_document_back_url, kyc_selfie_url, kyc_document_url, is_demo, is_admin, created_at FROM users" . $where . " ORDER BY id DESC LIMIT ? OFFSET ?";
$stmt = $conn->prepare($sql);
if ($types !== '') {
    $all = array_merge($params, [$perPage, $offset]);
    $stmt->bind_param($types . 'ii', ...$all);
} else {
    $stmt->bind_param('ii', $perPage, $offset);
}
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

// Total pending-KYC count for the dashboard/sidebar, across all pages.
$pendingKycCount = (int) $conn->query("SELECT COUNT(*) AS c FROM users WHERE kyc_status <> 'verified' OR kyc_document_url IS NULL OR kyc_document_url = ''")->fetch_assoc()['c'];

json_success('Users retrieved', ['users' => $users, 'count' => count($users), 'total' => $total, 'page' => $page, 'perPage' => $perPage, 'totalPages' => (int) max(1, ceil($total / $perPage)), 'pendingKyc' => $pendingKycCount]);
