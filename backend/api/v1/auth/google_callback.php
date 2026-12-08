<?php
/**
 * GET /api/v1/auth/google/callback.php?code=...&state=...
 *
 * Google redirects the browser here after consent. We verify the state,
 * exchange the code for the user's profile, create or sign in the account and
 * forward the browser back to the app deep link with ?google_token=<handoff>.
 * The app then trades that single-use token for the session via
 * /auth/google/session, so the JWT never travels through a URL.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/oauth_google.php';
require_once __DIR__ . '/../../../includes/google_handoff.php';

function google_finish(string $appRedirect, array $params): void {
    $base = $appRedirect !== '' ? $appRedirect : 'revolut://auth/callback';
    $separator = str_contains($base, '?') ? '&' : '?';
    $target = $base . $separator . http_build_query($params);

    header('Set-Cookie: ' . GOOGLE_STATE_COOKIE . '=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax');

    if (preg_match('#^(https?://|revolut://|exp://)#', $target)) {
        header('Location: ' . $target, true, 302);
        exit;
    }

    json_error('Invalid redirect target', 400);
}

$error = $_GET['error'] ?? '';
$code = (string) ($_GET['code'] ?? '');
$state = (string) ($_GET['state'] ?? '');
$appRedirect = google_redirect_from_state($state);

if (!google_is_configured()) {
    google_finish($appRedirect, ['google_error' => 'Google sign-in is not configured on this server']);
    exit;
}

if ($error !== '') {
    google_finish($appRedirect, ['google_error' => 'Google sign-in was cancelled']);
    exit;
}

if ($code === '' || !google_state_is_valid($state)) {
    google_finish($appRedirect, ['google_error' => 'Google sign-in session expired. Please try again.']);
    exit;
}

try {
    $profile = google_profile_from_code($code);
    $session = google_login_or_register($profile);

    $handoff = bin2hex(random_bytes(24));
    google_handoff_store($handoff, $session);

    google_finish($appRedirect, ['google_token' => $handoff]);
} catch (Throwable $e) {
    google_finish($appRedirect, ['google_error' => $e->getMessage()]);
}
