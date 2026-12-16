<?php
/**
 * GET /api/v1/sync/state.php
 *
 * Small change token for the signed-in user. The app polls this every few
 * seconds. When the token changes (admin balance adjust, new transaction,
 * notification, KYC decision), the app reloads the data it shows.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$userId = (int) $user['id'];
$conn = get_db_connection();

$parts = [];

// Wallet balances and status per currency.
$walletParts = [];
$stmt = $conn->prepare("SELECT currency, balance_minor, status FROM wallets WHERE user_id = ? ORDER BY id ASC");
$stmt->bind_param("i", $userId);
$stmt->execute();
$res = $stmt->get_result();
while ($row = $res->fetch_assoc()) {
    $walletParts[] = $row['currency'] . ':' . $row['balance_minor'] . ':' . $row['status'];
}
$stmt->close();
$parts[] = 'w=' . implode(',', $walletParts);

// Transactions: count and newest id catch new rows and reversals.
$stmt = $conn->prepare("SELECT COUNT(*) AS cnt, COALESCE(MAX(id), 0) AS max_id FROM transactions WHERE user_id = ?");
$stmt->bind_param("i", $userId);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
$parts[] = 't=' . (int) ($row['cnt'] ?? 0) . ':' . (int) ($row['max_id'] ?? 0);

// Notifications: count, newest id and unread count.
$stmt = $conn->prepare("SELECT COUNT(*) AS cnt, COALESCE(MAX(id), 0) AS max_id, COALESCE(SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END), 0) AS unread FROM notifications WHERE user_id = ?");
$stmt->bind_param("i", $userId);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
$parts[] = 'n=' . (int) ($row['cnt'] ?? 0) . ':' . (int) ($row['max_id'] ?? 0) . ':' . (int) ($row['unread'] ?? 0);

// Profile status shown in the app (KYC tier, verification).
$stmt = $conn->prepare("SELECT kyc_status, tier FROM users WHERE id = ? LIMIT 1");
$stmt->bind_param("i", $userId);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
$parts[] = 'u=' . (($row['kyc_status'] ?? '') . ':' . ($row['tier'] ?? ''));

json_success('Sync state retrieved', [
    'state' => md5(implode('|', $parts)),
]);
