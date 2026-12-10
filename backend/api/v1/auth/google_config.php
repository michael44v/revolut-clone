<?php
/**
 * GET /api/v1/auth/google_config
 *
 * Public Google sign-in settings for the web build. Web Google login uses
 * Google Identity Services with the Web client ID, and that ID is a public
 * identifier (it ships in the APK and in this response). Returning it here
 * lets one server-side value feed the web page: set GOOGLE_CLIENT_ID (or the
 * committed fallback in config/google_client_id.php) once and both the
 * native app and the browser sign-in use it.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/google_signin.php';

$ids = google_client_ids();

json_success('Google sign-in settings', [
    'configured' => $ids !== [],
    'webClientId' => $ids[0] ?? '',
    'clientIds' => $ids,
]);
