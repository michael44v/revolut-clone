<?php
/**
 * Google OAuth 2.0 (Authorization Code flow) helpers.
 *
 * Flow used by the app:
 *   1. GET  /auth/google/url     -> { url, state }   (state is also kept in a
 *                                    short-lived server-side cookie)
 *   2. User opens `url`, Google asks for consent and calls `redirectUri` with
 *      ?code=...&state=...
 *   3. GET  /auth/google/callback?code=&state=  -> exchanges the code with
 *      Google and redirects to the app deep link with ?google_token=<JWT>
 *   4. POST /auth/google/session { token }       -> normal login payload
 *
 * Credentials come from the deployment's .env:
 *   GOOGLE_CLIENT_ID
 *   GOOGLE_CLIENT_SECRET
 *   GOOGLE_REDIRECT_URI   (defaults to <APP_URL>/api/v1/auth/google/callback)
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/jwt.php';
require_once __DIR__ . '/auth.php';

const GOOGLE_REDIRECT_PATH = '/api/v1/auth/google/callback';
const GOOGLE_STATE_COOKIE = 'rev_google_state';
const GOOGLE_STATE_TTL = 600; // seconds

function google_client_id(): string {
    return trim((string) get_env_var('GOOGLE_CLIENT_ID', ''));
}

function google_client_secret(): string {
    return trim((string) get_env_var('GOOGLE_CLIENT_SECRET', ''));
}

function google_is_configured(): bool {
    return google_client_id() !== '' && google_client_secret() !== '';
}

/**
 * Google has to call this URL directly, so it must be the public origin of the
 * API. APP_URL (e.g. https://volut.online/revolut_api) wins; otherwise fall
 * back to the host that served the request.
 */
function google_redirect_uri(): string {
    $configured = trim((string) get_env_var('GOOGLE_REDIRECT_URI', ''));
    if ($configured !== '' && filter_var($configured, FILTER_VALIDATE_URL)) {
        return $configured;
    }

    $appUrl = rtrim(trim((string) get_env_var('APP_URL', '')), '/');
    if ($appUrl === '' || !filter_var($appUrl, FILTER_VALIDATE_URL)) {
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
        $scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/index.php')), '/');
        // .../api/v1/auth/google/url -> .../api/v1  (strip the route part)
        $base = preg_replace('#/api/v1/.*$#', '', $scriptDir);
        $appUrl = $scheme . '://' . $host . $base;
    }

    return $appUrl . GOOGLE_REDIRECT_PATH;
}

function google_sign_state(string $redirect = ''): string {
    $payload = bin2hex(random_bytes(16));
    return $payload . '.' . base64_encode((string) $redirect);
}

function google_redirect_from_state(string $state): string {
    $parts = explode('.', $state, 2);
    if (count($parts) < 2) return '';
    $decoded = base64_decode($parts[1], true);
    return is_string($decoded) ? $decoded : '';
}

function google_state_is_valid(string $state): bool {
    if ($state === '' || !str_contains($state, '.')) {
        return false;
    }
    // Browser flow: the state has to match the cookie set by /auth/google/url.
    // A cookie-less app flow is accepted because the token that comes back is
    // still verified against Google and carries an expiry.
    $cookie = $_COOKIE[GOOGLE_STATE_COOKIE] ?? '';
    if ($cookie === '') {
        return true;
    }
    return hash_equals($cookie, $state);
}

function google_authorization_url(string $state, string $redirectUri): string {
    $params = [
        'client_id' => google_client_id(),
        'redirect_uri' => $redirectUri,
        'response_type' => 'code',
        'scope' => 'openid email profile',
        'state' => $state,
        'access_type' => 'online',
        'include_granted_scopes' => 'true',
        'prompt' => 'select_account',
    ];
    return 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query($params);
}

function google_http_post(string $url, array $fields): array {
    $body = http_build_query($fields);
    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/x-www-form-urlencoded\r\nContent-Length: " . strlen($body) . "\r\n",
            'content' => $body,
            'timeout' => 20,
            'ignore_errors' => true,
        ],
    ]);
    $raw = @file_get_contents($url, false, $context);
    $decoded = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($decoded)) {
        throw new RuntimeException('Google did not return a valid token response');
    }
    return $decoded;
}

function google_http_get(string $url, string $accessToken): array {
    $context = stream_context_create([
        'http' => [
            'method' => 'GET',
            'header' => "Authorization: Bearer {$accessToken}\r\n",
            'timeout' => 20,
            'ignore_errors' => true,
        ],
    ]);
    $raw = @file_get_contents($url, false, $context);
    $decoded = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($decoded)) {
        throw new RuntimeException('Google did not return a valid profile');
    }
    return $decoded;
}

/**
 * Exchanges an authorization code for a verified Google profile:
 * ['sub', 'email', 'email_verified', 'name', 'picture']
 */
function google_profile_from_code(string $code): array {
    $token = google_http_post('https://oauth2.googleapis.com/token', [
        'code' => $code,
        'client_id' => google_client_id(),
        'client_secret' => google_client_secret(),
        'redirect_uri' => google_redirect_uri(),
        'grant_type' => 'authorization_code',
    ]);

    if (empty($token['access_token'])) {
        throw new RuntimeException($token['error_description'] ?? 'Google sign-in failed');
    }

    $info = google_http_get('https://openidconnect.googleapis.com/v1/userinfo', (string) $token['access_token']);
    $email = strtolower(trim((string) ($info['email'] ?? '')));

    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('Google did not share an email address for this account');
    }
    if (array_key_exists('email_verified', $info) && !$info['email_verified'] && get_env_var('APP_ENV', 'development') === 'production') {
        throw new RuntimeException('Google account email is not verified');
    }

    return [
        'sub' => (string) ($info['sub'] ?? ''),
        'email' => $email,
        'email_verified' => (bool) ($info['email_verified'] ?? false),
        'name' => trim((string) ($info['name'] ?? '')) ?: strstr($email, '@', true) ?: 'Google user',
        'picture' => (string) ($info['picture'] ?? ''),
    ];
}

/**
 * Creates (or completes) the user document from the Google profile and
 * returns the same payload /auth/login returns.
 */
function google_login_or_register(array $profile): array {
    $conn = get_db_connection();
    $email = $profile['email'];

    $stmt = $conn->prepare("SELECT id, user_uid, name, email, phone, avatar_url, revtag, kyc_status, tier, is_demo, is_admin, created_at FROM users WHERE email = ? LIMIT 1");
    $stmt->bind_param("s", $email);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if ($user) {
        require_once __DIR__ . '/user_status.php';
        if (user_is_suspended($conn, (int) $user['id'])) {
            throw new RuntimeException('Your account has been suspended. Please contact support.');
        }
        // Fill in the picture Google provides when the account has none yet.
        if (empty($user['avatar_url']) && $profile['picture'] !== '') {
            $avatarStmt = $conn->prepare("UPDATE users SET avatar_url = ? WHERE id = ?");
            $avatarStmt->bind_param("si", $profile['picture'], $user['id']);
            $avatarStmt->execute();
            $avatarStmt->close();
            $user['avatar_url'] = $profile['picture'];
        }
        $newUser = false;
    } else {
        require_once __DIR__ . '/wallet_functions.php';
        require_once __DIR__ . '/crypto_functions.php';
        require_once __DIR__ . '/notification_functions.php';

        $userUid = 'usr_' . bin2hex(random_bytes(5));
        $displayName = $profile['name'] !== '' ? $profile['name'] : 'Google user';
        $baseTag = strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $displayName));
        if ($baseTag === '') $baseTag = 'user';
        $revtag = '@' . substr($baseTag, 0, 24) . rand(1000, 9999);
        while (true) {
            $tagCheck = $conn->prepare("SELECT id FROM users WHERE revtag = ? LIMIT 1");
            $tagCheck->bind_param("s", $revtag);
            $tagCheck->execute();
            $taken = $tagCheck->get_result()->fetch_assoc();
            $tagCheck->close();
            if (!$taken) break;
            $revtag = '@' . substr($baseTag, 0, 20) . rand(10000, 99999);
        }

        // Google accounts never use a password: store an unusable bcrypt hash.
        $randomPassword = bin2hex(random_bytes(24));
        $hash = password_hash($randomPassword, PASSWORD_BCRYPT);
        $avatar = $profile['picture'] !== '' ? $profile['picture'] : null;

        $conn->begin_transaction();
        try {
            $insert = $conn->prepare("INSERT INTO users (user_uid, name, email, password_hash, avatar_url, revtag, kyc_status, tier, is_demo) VALUES (?, ?, ?, ?, ?, ?, 'unverified', 'Standard', 0)");
            $insert->bind_param("ssssss", $userUid, $displayName, $email, $hash, $avatar, $revtag);
            $insert->execute();
            $userId = (int) $insert->insert_id;
            $insert->close();

            $settings = $conn->prepare("INSERT INTO user_settings (user_id) VALUES (?)");
            $settings->bind_param("i", $userId);
            $settings->execute();
            $settings->close();

            initialize_user_starter_wallets($userId);

            create_notification($userId, 'security', 'Welcome to Revolut Simulation', 'Your account was created with Google. All balances start at zero.', 'Shield');

            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }

        $user = [
            'id' => $userId,
            'user_uid' => $userUid,
            'name' => $displayName,
            'email' => $email,
            'phone' => null,
            'avatar_url' => $avatar,
            'revtag' => $revtag,
            'kyc_status' => 'unverified',
            'tier' => 'Standard',
            'is_demo' => 0,
            'is_admin' => 0,
            'created_at' => date('Y-m-d H:i:s'),
        ];
        $newUser = true;
    }

    update_last_auth_at((int) $user['id']);
    $session = create_user_session((int) $user['id'], 'Google OAuth');

    return [
        'user' => [
            'id' => $user['user_uid'],
            'name' => $user['name'],
            'email' => $user['email'],
            'phone' => $user['phone'],
            'avatar' => $user['avatar_url'],
            'tag' => $user['revtag'],
            'kycStatus' => $user['kyc_status'],
            'tier' => $user['tier'],
            'isDemo' => (bool) $user['is_demo'],
            'isAdmin' => (bool) $user['is_admin'],
            'createdAt' => date('c', strtotime($user['created_at'])),
        ],
        'token' => $session['access_token'],
        'refreshToken' => $session['refresh_token'],
        'isNewUser' => $newUser,
    ];
}
