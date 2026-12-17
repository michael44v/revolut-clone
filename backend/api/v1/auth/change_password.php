<?php
/**
 * POST /api/v1/auth/change_password.php
 * Change the signed-in user's password.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';

enforce_rate_limit('change_password', 10, 60);

$user = require_authenticated_user();
$input = get_json_input();

$newPassword = (string) ($input['newPassword'] ?? $input['new_password'] ?? '');
$confirmPassword = (string) ($input['confirmPassword'] ?? $input['confirm_password'] ?? '');

if (strlen($newPassword) < 6) {
    json_error('New password must be at least 6 characters', 400);
}

if ($confirmPassword !== '' && $confirmPassword !== $newPassword) {
    json_error('New passwords do not match', 400);
}

$conn = get_db_connection();

$newHash = password_hash($newPassword, PASSWORD_BCRYPT);
$stmt = $conn->prepare("UPDATE users SET password_hash = ? WHERE id = ?");
$stmt->bind_param("si", $newHash, $user['id']);
$stmt->execute();
$stmt->close();

json_success('Password changed successfully', null);
