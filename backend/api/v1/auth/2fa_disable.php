<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/totp_functions.php';

$user = require_authenticated_user();
$input = get_json_input();
$code = trim($input['code'] ?? '');

$conn = get_db_connection();
$stmt = $conn->prepare("SELECT secret, enabled FROM user_2fa WHERE user_id = ? LIMIT 1");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$row || !(int) $row['enabled']) {
    json_error('2FA is not enabled', 400);
}
if (!totp_verify($row['secret'], $code)) {
    json_error('Invalid 2FA code', 400);
}

$stmt = $conn->prepare("DELETE FROM user_2fa WHERE user_id = ?");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$stmt->close();

json_success('2FA disabled', ['enabled' => false]);
