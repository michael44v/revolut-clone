<?php
/**
 * POST /api/v1/auth/change_password.php
 * Change the signed-in user's password after verifying the current one.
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

$currentPassword = (string) ($input['currentPassword'] ?? $input['current_password'] ?? '');
$newPassword = (string) ($input['newPassword'] ?? $input['new_password'] ?? '');
$confirmPassword = (string) ($input['confirmPassword'] ?? $input['confirm_password'] ?? '');

if ($currentPassword === '') {
    json_error('Enter your current password', 400);
}

if (strlen($newPassword) < 6) {
    json_error('New password must be at least 6 characters', 400);
}

if ($confirmPassword !== '' && $confirmPassword !== $newPassword) {
    json_error('New passwords do not match', 400);
}

if ($newPassword === $currentPassword) {
    json_error('New password must be different from the current one', 400);
}

$conn = get_db_connection();

$stmt = $conn->prepare("SELECT password_hash, is_demo FROM users WHERE id = ? LIMIT 1");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$row) {
    json_error('User account not found', 404);
}

$hash = $row['password_hash'] ?? '';
$isValid = password_verify($currentPassword, $hash);
if (!$isValid && !empty($row['is_demo']) && ($currentPassword === 'demo' || $currentPassword === 'demo123')) {
    $isValid = true;
}

if (!$isValid) {
    json_error('Current password is incorrect', 401);
}

$newHash = password_hash($newPassword, PASSWORD_BCRYPT);
$stmt = $conn->prepare("UPDATE users SET password_hash = ? WHERE id = ?");
$stmt->bind_param("si", $newHash, $user['id']);
$stmt->execute();
$stmt->close();

json_success('Password changed successfully', null);
