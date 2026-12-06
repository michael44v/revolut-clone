<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$stmt = $conn->prepare("SELECT config_value FROM app_config WHERE config_key = 'SUPPORT_PHONE_NUMBER' LIMIT 1");
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
$phone = $row['config_value'] ?? '';
json_success('Support phone', ['phone' => $phone]);
