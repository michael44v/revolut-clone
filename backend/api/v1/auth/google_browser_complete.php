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
    $session = google_login_or_register($profile);
    json_success('Signed in with Google', $session);
} catch (Throwable $e) {
    json_error($e->getMessage(), 401);
}
