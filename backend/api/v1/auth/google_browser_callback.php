<?php
/**
 * POST /api/v1/auth/google_browser_callback.php
 *
 * Google posts `credential` (a signed ID token) here after the user signs in
 * in the browser. We verify the token with the same checker the native app
 * uses, keep the profile in a one-time ticket, and send the browser back to
 * the app with `revolut://auth-callback?ticket=...`.
 *
 * This URL must be listed as an Authorized redirect URI on the Google Cloud
 * Web OAuth client, or Google refuses to post here.
 */

require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/google_signin.php';
require_once __DIR__ . '/../../../includes/google_browser_tickets.php';

enforce_rate_limit('google_browser_callback', 30, 60);

$returnTo = trim((string) ($_POST['state'] ?? ''));
if ($returnTo === '' || !preg_match('#^[a-z][a-z0-9+.\-]*://#i', $returnTo)) {
    $returnTo = 'revolut://auth-callback';
}

/** Renders a small page that returns the user to the app. */
function google_browser_render_return(string $returnTo, string $ticket): void
{
    $separator = strpos($returnTo, '?') === false ? '?' : '&';
    $target = $returnTo . $separator . 'ticket=' . rawurlencode($ticket);
    $safeTarget = htmlspecialchars($target, ENT_QUOTES, 'UTF-8');

    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<title>Return to Revolut</title><style>'
        . 'body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;'
        . 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;'
        . 'background:#0c0b1e;color:#fff;padding:24px}.card{max-width:380px;text-align:center}'
        . 'h1{font-size:22px;margin:0 0 8px}p{color:#b9b7c9;font-size:15px;line-height:1.5;margin:0 0 24px}'
        . 'a.btn{display:inline-block;padding:14px 28px;border-radius:999px;background:#5f7cff;color:#fff;'
        . 'text-decoration:none;font-weight:600}</style></head><body><div class="card">'
        . '<h1>Signed in with Google</h1><p>Tap the button to go back to the app.</p>'
        . '<a class="btn" href="' . $safeTarget . '">Return to Revolut</a>'
        . '</div><script>try{location.replace(' . json_encode($target) . ');}catch(e){}</script>'
        . '</body></html>';
    exit;
}

/** Renders a readable failure and stops. */
function google_browser_render_error(string $message): void
{
    header('Content-Type: text/html; charset=utf-8', true, 400);
    header('Cache-Control: no-store');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<title>Google sign-in</title><style>'
        . 'body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;'
        . 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;'
        . 'background:#0c0b1e;color:#fff;padding:24px}.card{max-width:380px;text-align:center}'
        . 'h1{font-size:22px;margin:0 0 8px}p{color:#ffb4b4;font-size:15px;line-height:1.5;margin:0}'
        . '</style></head><body><div class="card"><h1>Sign-in failed</h1><p>'
        . htmlspecialchars($message, ENT_QUOTES, 'UTF-8')
        . '</p></div></body></html>';
    exit;
}

$credential = trim((string) ($_POST['credential'] ?? ''));

// Google's login CSRF check: the cookie value must match the posted field.
// Some browsers block the cookie in a Custom Tab; missing it is logged, a
// mismatch is always rejected.
$cookieToken = (string) ($_COOKIE['g_csrf_token'] ?? '');
$postedToken = (string) ($_POST['g_csrf_token'] ?? '');
if ($cookieToken !== '' && $postedToken !== '' && !hash_equals($cookieToken, $postedToken)) {
    google_browser_render_error('Google could not confirm this sign-in. Please try again.');
}

if ($credential === '') {
    google_browser_render_error('Google did not return a sign-in token. Please try again.');
}

try {
    $profile = google_profile_from_id_token($credential);
    $ticket = google_browser_create_ticket($profile);
    google_browser_render_return($returnTo, $ticket);
} catch (Throwable $e) {
    error_log('google_browser_callback: ' . $e->getMessage());
    google_browser_render_error('Sign-in with Google did not finish. Please go back to the app and try again.');
}
