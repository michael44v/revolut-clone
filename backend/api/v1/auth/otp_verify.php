<?php
/**
 * POST /auth/otp/verify  { phone, purpose, code }
 *   register -> also returns a one-time `registerTicket` for /auth/register
 *   login    -> also returns a one-time `loginTicket` for /auth/otp/login-complete
 *
 * Verifies the 6-digit code against its hashed challenge. The response
 * never issues a session: login completes only in otp_login_complete.php
 * after the password was checked, and registration completes only in
 * register.php with the ticket from here.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/sms_otp.php';

enforce_rate_limit('otp_verify', 15, 60);

$input = get_json_input();
$phone = normalize_phone_number((string) ($input['phone'] ?? ''));
$purpose = trim((string) ($input['purpose'] ?? ''));
$code = preg_replace('/\D+/', '', (string) ($input['code'] ?? '')) ?? '';

if (!validate_phone_number($phone)) {
    json_error('Enter a valid phone number, including the country code', 400);
}
if ($purpose !== SMS_OTP_PURPOSE_REGISTER && $purpose !== SMS_OTP_PURPOSE_LOGIN) {
    json_error('Invalid verification purpose', 400);
}
if (strlen($code) !== 6) {
    json_error('Enter the 6-digit code from the SMS.', 400);
}

$conn = get_db_connection();

// Login codes are hashed against the stored number form, same as on send.
$userId = 0;
if ($purpose === SMS_OTP_PURPOSE_LOGIN) {
    $digits = ltrim($phone, '+');
    $stmt = $conn->prepare(
        "SELECT id, phone FROM users WHERE phone = ? OR phone = ? OR REPLACE(phone, ' ', '') = ? LIMIT 1"
    );
    $stmt->bind_param('sss', $phone, $digits, $phone);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$user) {
        json_error('No active code for this number. Request a new code.', 400);
    }
    $userId = (int) $user['id'];
    $phone = normalize_phone_number((string) $user['phone']);
}

$result = sms_otp_verify_code($conn, $phone, $purpose, $code);
if (!$result['ok']) {
    json_error($result['error'], 400);
}

$ticket = sms_otp_issue_ticket($conn, (int) $result['challenge_id'], $purpose, $userId);
$ticketKey = $purpose === SMS_OTP_PURPOSE_REGISTER ? 'registerTicket' : 'loginTicket';

json_success('Phone number verified.', [
    $ticketKey => $ticket,
    'expiresInSeconds' => SMS_OTP_TTL_SECONDS,
]);
