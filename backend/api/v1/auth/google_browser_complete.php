<?php
/**
 * POST /api/v1/auth/google/browser-complete  { ticket }
 *
 * The app returns from the browser with a short one-time ticket. The ticket is
 * consumed here and turned into the same session /auth/login returns, so the
 * app needs no new session logic.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/google_signin.php';
require_once __DIR__ . '/../../../includes/google_browser_tickets.php';

enforce_rate_limit('google_browser_complete', 30, 60);

if (!google_is_configured()) {
    json_error('Google sign-in is not configured on this server', 503, ['configured' => false]);
}

$input = get_json_input();
$ticket = trim((string) ($input['ticket'] ?? ''));

if ($ticket === '') {
    json_error('Missing Google sign-in ticket', 400);
}

try {
    $profile = google_browser_consume_ticket($ticket);

    // A 2FA account still needs its Authenticator code after Google.
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT id FROM users WHERE email = ? LIMIT 1");
    $stmt->bind_param('s', $profile['email']);
    $stmt->execute();
    $existing = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if ($existing && user_2fa_enabled((int) $existing['id'])) {
        $totpCode = trim((string) ($input['totpCode'] ?? $input['code'] ?? ''));
        if ($totpCode === '') {
            json_error('Enter the 6-digit code from your Authenticator app', 401, [
                'requires2fa' => true,
                'ticket' => auth_2fa_create_ticket((int) $existing['id']),
                'expiresInSeconds' => AUTH_2FA_TICKET_TTL,
            ]);
        }
        if (!verify_user_totp_code((int) $existing['id'], $totpCode)) {
            json_error('That Authenticator code is not correct. Try the next code.', 401, [
                'requires2fa' => true,
                'ticket' => auth_2fa_create_ticket((int) $existing['id']),
                'expiresInSeconds' => AUTH_2FA_TICKET_TTL,
            ]);
        }
    }

    $session = google_login_or_register($profile);
    json_success('Signed in with Google', $session);
} catch (Throwable $e) {
    json_error($e->getMessage(), 401);
}
