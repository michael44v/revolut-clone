<?php
/**
 * GET /api/v1/auth/google/url.php
 *
 * Returns the Google consent URL to open, plus a short-lived `state` that is
 * also stored in a cookie so the browser callback can verify it.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/oauth_google.php';

enforce_rate_limit('google_url', 30, 60);

if (!google_is_configured()) {
    json_error('Google sign-in is not configured on this server', 503, ['configured' => false]);
}

$input = get_json_input();
$appRedirect = trim((string) (($input['redirect'] ?? $_GET['redirect'] ?? '') ?: ''));

$redirectUri = google_redirect_uri();
$state = google_sign_state($appRedirect);

header('Set-Cookie: ' . GOOGLE_STATE_COOKIE . '=' . rawurlencode($state)
    . '; Max-Age=' . GOOGLE_STATE_TTL
    . '; Path=/; HttpOnly; SameSite=Lax'
    . ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? '; Secure' : ''));

json_success('Google sign-in URL generated', [
    'url' => google_authorization_url($state, $redirectUri),
    'redirectUri' => $redirectUri,
    'expiresIn' => GOOGLE_STATE_TTL,
    'configured' => true,
]);
