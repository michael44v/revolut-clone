<?php
/**
 * POST /api/v1/auth/google_session.php  { token }
 *
 * Exchanges the single-use token from the Google callback for the real
 * session (user + JWT). Same response shape as /auth/login.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/google_handoff.php';

enforce_rate_limit('google_session', 20, 60);

$input = get_json_input();
$token = trim((string) ($input['token'] ?? ''));

if ($token === '') {
    json_error('Missing Google sign-in token', 400);
}

$session = google_handoff_take($token);
if (!$session) {
    json_error('Google sign-in link expired. Please try again.', 401);
}

json_success('Signed in with Google', $session);
