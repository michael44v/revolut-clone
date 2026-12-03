<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$stmt = $conn->prepare("SELECT t.*, u.name AS user_name, u.email AS user_email, u.revtag AS user_revtag FROM transactions t LEFT JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 200");
$stmt->execute();
$res = $stmt->get_result();

$transactions = [];
while ($row = $res->fetch_assoc()) {
    $transactions[] = $row;
}
$stmt->close();

json_success('Transactions retrieved', ['transactions' => $transactions, 'count' => count($transactions)]);
