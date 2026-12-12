<?php
/**
 * Google Sign-In Web OAuth client ID (public identifier, not a secret).
 *
 * This is the audience value inside Google ID tokens. It is safe to commit:
 * the same value ships inside the mobile APK and the web bundle.
 *
 * Order of precedence in google_client_id():
 *   1. GOOGLE_CLIENT_ID / GOOGLE_CLIENT_IDS in the server .env
 *   2. GOOGLE_WEB_CLIENT_ID_FALLBACK below
 *   3. empty string = Google sign-in is off
 *
 * To turn Google sign-in on, paste the Web client ID between the quotes.
 */
if (!defined('GOOGLE_WEB_CLIENT_ID_FALLBACK')) {
    define('GOOGLE_WEB_CLIENT_ID_FALLBACK', '48258980980-u4umrv8ja53hq6046bfhond33oged7jn.apps.googleusercontent.com');
}
