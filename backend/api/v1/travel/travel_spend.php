<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$stmt = $conn->prepare("SELECT category, country, currency, SUM(amount_minor) AS total_minor, COUNT(*) AS cnt FROM travel_spend WHERE user_id = ? GROUP BY category, country, currency ORDER BY total_minor DESC");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) $rows[] = $r;
$stmt->close();

json_success('Travel spend summary', ['summary' => $rows]);
