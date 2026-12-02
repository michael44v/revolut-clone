<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/totp_functions.php';

$user = require_authenticated_user();
$secret = totp_generate_secret();

$conn = get_db_connection();
$stmt = $conn->prepare("INSERT INTO user_2fa (user_id, secret, enabled) VALUES (?, ?, 0) ON DUPLICATE KEY UPDATE secret = VALUES(secret), enabled = 0, updated_at = NOW()");
$stmt->bind_param("is", $user['id'], $secret);
$stmt->execute();
$stmt->close();

$issuer = 'RevolutClone';
$account = $user['email'];
$otpauth = "otpauth://totp/{$issuer}:{$account}?secret={$secret}&issuer={$issuer}&algorithm=SHA1&digits=6&period=30";

json_success('2FA setup started', [
    'secret' => $secret,
    'otpauthUrl' => $otpauth,
]);
