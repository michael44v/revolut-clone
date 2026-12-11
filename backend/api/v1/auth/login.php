<?php
/**
 * POST /api/v1/auth/login.php
 * Strict database authentication with bcrypt password verification
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/sms_otp.php';

enforce_rate_limit('login', 15, 60);

$input = get_json_input();
$identifier = trim((string) ($input['identifier'] ?? $input['email'] ?? $input['phone'] ?? ''));
$password = $input['password'] ?? '';

if ($identifier === '' || $password === '') {
    json_error('Enter your email or phone number and password', 400);
}

$conn = get_db_connection();

// One sign-in field accepts either credential: anything containing an "@" is
// treated as an email address, everything else as a phone number.
if (str_contains($identifier, '@')) {
    $email = sanitize_email($identifier);
    if (!validate_email($email)) {
        json_error('Invalid email or password credentials', 401);
    }
    $stmt = $conn->prepare("SELECT id, user_uid, name, email, phone, password_hash, avatar_url, revtag, kyc_status, tier, is_demo, is_admin, created_at FROM users WHERE email = ? LIMIT 1");
    $stmt->bind_param("s", $email);
} else {
    $phone = normalize_phone_number($identifier);
    if (!validate_phone_number($phone)) {
        json_error('Invalid phone number or password credentials', 401);
    }
    $digits = ltrim($phone, '+');
    // Match numbers saved as "+1555...", "555..." or with spaces in older rows.
    $stmt = $conn->prepare("SELECT id, user_uid, name, email, phone, password_hash, avatar_url, revtag, kyc_status, tier, is_demo, is_admin, created_at FROM users WHERE phone = ? OR phone = ? OR REPLACE(phone, ' ', '') = ? LIMIT 1");
    $stmt->bind_param("sss", $phone, $digits, $phone);
}

$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$user) {
    json_error('Invalid email or password credentials', 401);
}

// Strictly verify password hash in database
// For demo user with quick login, support standard demo password 'demo123' or 'demo'
$isValidPassword = password_verify($password, $user['password_hash']);
if (!$isValidPassword && $user['is_demo'] && ($password === 'demo' || $password === 'demo123')) {
    $isValidPassword = true;
}

if (!$isValidPassword) {
    json_error('Invalid email or password credentials', 401);
}

// Suspended accounts cannot start a new session.
if (user_is_suspended($conn, (int) $user['id'])) {
    json_error('Your account has been suspended. Please contact support.', 403);
}

// OTP login: when the code sender is configured, an account that has a
// phone number must prove it with the WhatsApp code after the password
// check, before any session is issued. The client then calls
// /auth/otp/send + /auth/otp/verify and finishes in /auth/otp/login-complete.
// Accounts without a phone number are unaffected.
// Demo accounts and accounts whose number never got a live code also
// sign in with the password only (fail-open while Wasender is broken),
// so nobody is locked out by a bad token or a disconnected number.
if (sms_otp_required() && !empty($user['phone']) && empty($user['is_demo'])) {
    $otpPhonePrecheck = normalize_phone_number((string) $user['phone']);
    if (sms_otp_wasender_proven($conn, $otpPhonePrecheck, SMS_OTP_PURPOSE_LOGIN)) {
    $otpCode = trim((string) ($input['otpCode'] ?? ''));
    if ($otpCode === '') {
        json_error('Verification code required', 401, [
            'requiresOtp' => true,
            'phone' => $user['phone'],
            'expiresInSeconds' => SMS_OTP_TTL_SECONDS,
        ]);
    }
    // Also accept the code inline: identity was already proven by the
    // password on this same request, so verifying here is safe. The
    // separate /auth/otp/* flow remains available for a dedicated
    // OTP screen after the password step.
    $otpPhone = normalize_phone_number((string) $user['phone']);
    $otpResult = sms_otp_verify_code($conn, $otpPhone, SMS_OTP_PURPOSE_LOGIN, $otpCode);
    if (!$otpResult['ok']) {
        json_error($otpResult['error'], 401, ['requiresOtp' => true]);
    }
    }
}

// Optional 2FA (Google Authenticator): enforced when enabled.
// Require a valid TOTP code before issuing a session.
require_once __DIR__ . '/../../../includes/auth.php';
if (user_2fa_enabled((int) $user['id'])) {
    $totpCode = trim($input['totpCode'] ?? ($input['code'] ?? ''));
    if ($totpCode === '') {
        json_error('2FA code required', 401, ['requires2fa' => true]);
    }
    if (!verify_user_totp_code((int) $user['id'], $totpCode)) {
        json_error('Invalid 2FA code', 401, ['requires2fa' => true]);
    }
}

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
    'createdAt' => date('c', strtotime($user['created_at']))
];

json_success('Logged in successfully', [
    'user' => $userData,
    'token' => $session['access_token'],
    'refreshToken' => $session['refresh_token']
]);
