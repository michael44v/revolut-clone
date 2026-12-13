<?php
/**
 * POST /api/v1/auth/2fa/login  { ticket, code }
 *
 * Second step for a login that already proved the password plus SMS code
 * (or Google). The ticket comes from that step; the Authenticator code
 * finishes the sign-in. Nothing is issued without a valid code.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/user_status.php';

enforce_rate_limit('2fa_login', 15, 60);

$input = get_json_input();
$ticket = trim((string) ($input['ticket'] ?? ''));
$code = trim((string) ($input['code'] ?? ($input['totpCode'] ?? '')));

if ($ticket === '') {
    json_error('This sign-in step expired. Please sign in again.', 401);
}
if ($code === '') {
    json_error('Enter the 6-digit code from your Authenticator app', 400, ['requires2fa' => true]);
}

$userId = auth_2fa_consume_ticket($ticket);
if ($userId === null) {
    json_error('This sign-in step expired. Please sign in again.', 401);
}

if (!user_2fa_enabled($userId)) {
    json_error('Two-factor authentication is not enabled for this account.', 400);
}
if (!verify_user_totp_code($userId, $code)) {
    json_error('That Authenticator code is not correct. Try the next code.', 401, ['requires2fa' => true]);
}

$conn = get_db_connection();
$stmt = $conn->prepare(
    "SELECT id, user_uid, name, email, phone, avatar_url, revtag, kyc_status, tier, is_demo, is_admin, created_at
     FROM users WHERE id = ? LIMIT 1"
);
$stmt->bind_param('i', $userId);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$user) {
    json_error('User account does not exist or has been disabled', 401);
}
if (user_is_suspended($conn, $userId)) {
    json_error('Your account has been suspended. Please contact support.', 403);
}

json_success('Logged in successfully', auth_login_payload($user));
