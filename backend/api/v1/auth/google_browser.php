<?php
/**
 * GET /api/v1/auth/google_browser.php?return=revolut://auth-callback
 *
 * A small page opened in a real browser (Chrome Custom Tab) from the app.
 * Google blocks its sign-in page inside app web views, so the sign-in must
 * happen in the phone browser. The page shows the official Google button and
 * posts the ID token to google_browser_callback.php.
 *
 * Setup: the callback URL below must be listed as an Authorized redirect URI
 * on the Google Cloud Web OAuth client.
 */

require_once __DIR__ . '/../../../includes/google_signin.php';

$clientId = google_client_id();

$scheme = (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') ? 'https' : 'http';
$host = (string) ($_SERVER['HTTP_HOST'] ?? 'volut.online');
$dir = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
$callbackUrl = $scheme . '://' . $host . $dir . '/google_browser_callback.php';

$returnTo = trim((string) ($_GET['return'] ?? ''));
if ($returnTo === '' || !preg_match('#^[a-z][a-z0-9+.\-]*://#i', $returnTo)) {
    $returnTo = 'revolut://auth-callback';
}

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in with Google</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
         background: #0c0b1e; color: #ffffff; padding: 24px; }
  .card { width: 100%; max-width: 380px; text-align: center; }
  h1 { font-size: 22px; margin: 0 0 8px; }
  p { color: #b9b7c9; font-size: 15px; line-height: 1.5; margin: 0 0 24px; }
  .google-wrap { display: flex; justify-content: center; min-height: 46px; }
  .note { margin-top: 24px; font-size: 13px; color: #8b89a0; }
  a { color: #7c9cff; }
</style>
</head>
<body>
  <div class="card">
    <h1>Continue with Google</h1>
    <p>Sign in with your Google account to use Revolut.</p>
    <?php if ($clientId === ''): ?>
      <p><strong>Google sign-in is not set up on this server.</strong></p>
    <?php else: ?>
      <div id="g_id_onload"
           data-client_id="<?= htmlspecialchars($clientId, ENT_QUOTES, 'UTF-8') ?>"
           data-ux_mode="redirect"
           data-login_uri="<?= htmlspecialchars($callbackUrl, ENT_QUOTES, 'UTF-8') ?>"
           data-state="<?= htmlspecialchars($returnTo, ENT_QUOTES, 'UTF-8') ?>"
           data-auto_prompt="false"></div>
      <div class="google-wrap">
        <div class="g_id_signin"
             data-type="standard"
             data-theme="filled_blue"
             data-size="large"
             data-shape="pill"
             data-text="continue_with"
             data-logo_alignment="center"></div>
      </div>
      <p class="note">After you sign in, this page sends you back to the app.</p>
      <script src="https://accounts.google.com/gsi/client" async defer></script>
    <?php endif; ?>
  </div>
</body>
</html>
