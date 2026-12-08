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
    $session = google_login_or_register($profile);
    json_success('Signed in with Google', $session);
} catch (Throwable $e) {
    json_error($e->getMessage(), 401);
}
