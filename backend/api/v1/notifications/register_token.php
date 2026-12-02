<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$input = get_json_input();
$token = trim($input['token'] ?? '');
$platform = trim($input['platform'] ?? 'expo');

if ($token === '') {
    json_error('token is required', 400);
}

$conn = get_db_connection();
$stmt = $conn->prepare("INSERT INTO device_tokens (user_id, token, platform) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), platform = VALUES(platform), updated_at = NOW()");
$stmt->bind_param("iss", $user['id'], $token, $platform);
$stmt->execute();
$stmt->close();

json_success('Device token registered', ['token' => $token]);
