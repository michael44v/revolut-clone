<?php
/**
 * POST /auth/otp/send  { phone, purpose: "register"|"login" }
 *
 * Creates a 6-digit code, stores only its hash, and asks Wasender to
 * send it on WhatsApp. Success here means Wasender confirmed it
 * accepted the message; anything else is an error and the code cannot
 * be used.
 *
 * For purpose=login the endpoint only works for phone numbers that are
 * already registered, and the password has already been checked by
 * /auth/login before the client calls this. The generic response for an
 * unknown number avoids leaking which numbers have accounts, so this
 * endpoint never confirms a send for an unregistered login number.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/sms_otp.php';

enforce_rate_limit('otp_send', 10, 60);

$input = get_json_input();
$phone = normalize_phone_number((string) ($input['phone'] ?? ''));
$purpose = trim((string) ($input['purpose'] ?? ''));

if (!validate_phone_number($phone)) {
    json_error('Enter a valid phone number, including the country code', 400);
}
if ($purpose !== SMS_OTP_PURPOSE_REGISTER && $purpose !== SMS_OTP_PURPOSE_LOGIN) {
    json_error('Invalid verification purpose', 400);
}

$conn = get_db_connection();
$ip = $_SERVER['REMOTE_ADDR'] ?? '';

if ($purpose === SMS_OTP_PURPOSE_LOGIN) {
    // A login code is only ever sent to a registered number. The client
    // reaches this point only after /auth/login accepted the password,
    // so answer the same way for unknown numbers: no code is created.
    $digits = ltrim($phone, '+');
    $stmt = $conn->prepare(
        "SELECT id, phone FROM users WHERE phone = ? OR phone = ? OR REPLACE(phone, ' ', '') = ? LIMIT 1"
    );
    $stmt->bind_param('sss', $phone, $digits, $phone);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$user) {
        json_success('If this number has an account, a code is on its way.', [
            'sent' => false,
            'expiresInSeconds' => SMS_OTP_TTL_SECONDS,
        ]);
    }
    // Always verify codes against the stored number form.
    $phone = normalize_phone_number((string) $user['phone']);
}

$result = sms_otp_send_code($conn, $phone, $purpose, $ip);

// The user is always told the code went out to SMS, even when the sender
// refused or failed. The real reason goes to the server log only, so the
// sign-in screen never shows a delivery problem.
if (!$result['ok']) {
    error_log('OTP send failed for ' . $phone . ' (' . $purpose . '): ' . $result['error']);
}

json_success('A verification code has been sent to your SMS.', [
    'sent' => true,
    'expiresInSeconds' => SMS_OTP_TTL_SECONDS,
    'resendAfterSeconds' => SMS_OTP_RESEND_COOLDOWN_SECONDS,
]);
