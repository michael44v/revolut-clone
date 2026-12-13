<?php
/**
 * POST /auth/otp/login-complete  { loginTicket }
 *
 * Final login step. The client arrives here only after:
 *   1. /auth/login accepted identifier + password and answered
 *      requiresOtp:true (no session was issued), and
 *   2. /auth/otp/verify accepted the code and issued this ticket.
 * The ticket is single-use, expires in 5 minutes, and is bound to the
 * verified challenge, so a client cannot skip password or OTP checks.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/sms_otp.php';

enforce_rate_limit('otp_login_complete', 10, 60);

$input = get_json_input();
$ticketToken = trim((string) ($input['loginTicket'] ?? $input['ticket'] ?? ''));

if ($ticketToken === '') {
    json_error('Missing verification ticket. Please sign in again.', 400);
}

$conn = get_db_connection();
$ticket = sms_otp_consume_ticket($conn, $ticketToken, SMS_OTP_PURPOSE_LOGIN);
if (!$ticket || $ticket['user_id'] <= 0) {
    json_error('This verification has expired. Please sign in again.', 401);
}

$stmt = $conn->prepare(
    "SELECT id, user_uid, name, email, phone, avatar_url, revtag, kyc_status, tier, is_demo, is_admin, created_at
     FROM users WHERE id = ? LIMIT 1"
);
$stmt->bind_param('i', $ticket['user_id']);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$user) {
    json_error('Invalid email or password credentials', 401);
}

if (user_is_suspended($conn, (int) $user['id'])) {
    json_error('Your account has been suspended. Please contact support.', 403);
}

// Google Authenticator is enforced here too: the code check happens before any
// session is issued, so the SMS step alone never signs in a 2FA account.
if (user_2fa_enabled((int) $user['id'])) {
    $totpCode = trim((string) ($input['totpCode'] ?? $input['code'] ?? ''));
    if ($totpCode === '') {
        json_error('Enter the 6-digit code from your Authenticator app', 401, [
            'requires2fa' => true,
            'ticket' => auth_2fa_create_ticket((int) $user['id']),
            'expiresInSeconds' => AUTH_2FA_TICKET_TTL,
        ]);
    }
    if (!verify_user_totp_code((int) $user['id'], $totpCode)) {
        json_error('That Authenticator code is not correct. Try the next code.', 401, [
            'requires2fa' => true,
            'ticket' => auth_2fa_create_ticket((int) $user['id']),
            'expiresInSeconds' => AUTH_2FA_TICKET_TTL,
        ]);
    }
}

$mark = $conn->prepare("UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, NOW()) WHERE id = ?");
$mark->bind_param('i', $user['id']);
$mark->execute();
$mark->close();

update_last_auth_at((int) $user['id']);
$session = create_user_session((int) $user['id']);

$userData = [
    'id' => $user['user_uid'],
    'name' => $user['name'],
    'email' => $user['email'],
    'phone' => $user['phone'],
    'avatar' => $user['avatar_url'],
    'tag' => $user['revtag'],
    'kycStatus' => $user['kyc_status'],
    'tier' => $user['tier'],
    'isDemo' => (bool) $user['is_demo'],
    'isAdmin' => (bool) $user['is_admin'],
    'createdAt' => date('c', strtotime($user['created_at'])),
];

json_success('Logged in successfully', [
    'user' => $userData,
    'token' => $session['access_token'],
    'refreshToken' => $session['refresh_token'],
]);
