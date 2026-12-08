<?php
/**
 * GET /api/v1/auth/google/status.php
 *
 * Lets the app hide (or explain) the Google button when the deployment has no
 * Google OAuth client configured.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/oauth_google.php';

json_success('Google sign-in status', [
    'configured' => google_is_configured(),
]);
