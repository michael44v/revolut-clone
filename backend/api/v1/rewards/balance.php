<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$stmt = $conn->prepare("INSERT INTO rewards (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id = user_id");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$stmt->close();

$stmt = $conn->prepare("SELECT points_balance, cashback_balance_minor, cashback_currency, updated_at FROM rewards WHERE user_id = ? LIMIT 1");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

json_success('Rewards balance', ['rewards' => $row]);
