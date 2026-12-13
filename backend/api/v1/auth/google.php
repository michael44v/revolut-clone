<?php
/**
 * POST /api/v1/auth/google.php  { idToken }
 *
 * Signs in (or signs up) with a Google ID token produced by the native Google
 * Sign-In SDK. The token is verified against Google's public keys before any
 * account is touched; no client secret is involved.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/google_signin.php';
require_once __DIR__ . '/../../../config/database.php';

enforce_rate_limit('google_signin', 20, 60);

if (!google_is_configured()) {
    json_error('Google sign-in is not configured on this server', 503, ['configured' => false]);
}

$input = get_json_input();
$idToken = trim((string) ($input['idToken'] ?? $input['id_token'] ?? ''));

if ($idToken === '') {
    json_error('Missing Google ID token', 400);
}

try {
    $profile = google_profile_from_id_token($idToken);

    // Google Authenticator is enforced for accounts that turned it on. The
    // token proves the Google account, never the Authenticator code.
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
