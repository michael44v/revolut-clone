<?php
/**
 * Google Sign-In helpers (ID token verification, no client secret).
 *
 * The native app signs in with Google and posts the resulting ID token here.
 * We verify the RS256 signature against Google's published keys and check the
 * issuer, audience (the Web client ID), expiry and email verification, then
 * create or resume the account exactly like a password login does.
 *
 * Credentials come from the deployment's .env:
 *   GOOGLE_CLIENT_ID    Web OAuth client ID (the ID token audience)
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/app.php';
require_once __DIR__ . '/jwt.php';
require_once __DIR__ . '/auth.php';

require_once __DIR__ . '/../config/google_client_id.php';

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_JWKS_TTL = 3600;
const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

/**
 * Every accepted audience value. The server .env wins; the committed
 * fallback in config/google_client_id.php keeps Google sign-in working when
 * the server .env has no key (the usual deploy: FTP does not touch .env).
 */
function google_client_ids(): array {
    $ids = [];
    foreach (['GOOGLE_CLIENT_ID', 'GOOGLE_WEB_CLIENT_ID'] as $envKey) {
        $value = trim((string) get_env_var($envKey, ''));
        if ($value !== '') {
            $ids[] = $value;
        }
    }
    $multi = trim((string) get_env_var('GOOGLE_CLIENT_IDS', ''));
    if ($multi !== '') {
        foreach (preg_split('/[\s,;]+/', $multi) ?: [] as $value) {
            $value = trim($value);
            if ($value !== '') {
                $ids[] = $value;
            }
        }
    }
    if (defined('GOOGLE_WEB_CLIENT_ID_FALLBACK') && GOOGLE_WEB_CLIENT_ID_FALLBACK !== '') {
        $ids[] = GOOGLE_WEB_CLIENT_ID_FALLBACK;
    }
    return array_values(array_unique($ids));
}

function google_client_id(): string {
    $ids = google_client_ids();
    return $ids[0] ?? '';
}

function google_is_configured(): bool {
    return google_client_id() !== '';
}

function google_base64url_decode(string $value): string {
    $remainder = strlen($value) % 4;
    if ($remainder > 0) {
        $value .= str_repeat('=', 4 - $remainder);
    }
    $decoded = base64_decode(strtr($value, '-_', '+/'), true);
    if ($decoded === false) {
        throw new RuntimeException('Invalid Google token');
    }
    return $decoded;
}

/** Optional override so the verifier can be exercised without network access. */
function google_jwks_url(): string {
    $override = trim((string) get_env_var('GOOGLE_CERTS_URL', ''));
    return $override !== '' ? $override : GOOGLE_JWKS_URL;
}

/**
 * Google's signing keys, cached on disk for an hour. `$forceRefresh` is used
 * once when a token names a key id the cache does not know (key rotation).
 */
function google_signing_keys(bool $forceRefresh = false): array {
    $cacheFile = sys_get_temp_dir() . '/fintech_google_certs.json';

    if (!$forceRefresh && is_file($cacheFile) && (time() - filemtime($cacheFile)) < GOOGLE_JWKS_TTL) {
        $cached = json_decode((string) @file_get_contents($cacheFile), true);
        if (is_array($cached) && !empty($cached['keys'])) {
            return $cached['keys'];
        }
    }

    $context = stream_context_create([
        'http' => ['method' => 'GET', 'timeout' => 15, 'ignore_errors' => true],
    ]);
    $raw = @file_get_contents(google_jwks_url(), false, $context);
    $decoded = is_string($raw) ? json_decode($raw, true) : null;

    if (!is_array($decoded) || empty($decoded['keys'])) {
        throw new RuntimeException('Could not reach Google to verify the sign-in token. Please try again.');
    }

    @file_put_contents($cacheFile, json_encode($decoded));
    return $decoded['keys'];
}

function google_der_length(int $length): string {
    if ($length < 0x80) {
        return chr($length);
    }
    $bytes = ltrim(pack('N', $length), "\x00");
    return chr(0x80 | strlen($bytes)) . $bytes;
}

function google_der_sequence(string $contents): string {
    return "\x30" . google_der_length(strlen($contents)) . $contents;
}

function google_der_integer(string $bytes): string {
    $bytes = ltrim($bytes, "\x00");
    if ($bytes === '') {
        $bytes = "\x00";
    }
    if (ord($bytes[0]) > 0x7f) {
        $bytes = "\x00" . $bytes;
    }
    return "\x02" . google_der_length(strlen($bytes)) . $bytes;
}

function google_der_bit_string(string $bytes): string {
    return "\x03" . google_der_length(strlen($bytes) + 1) . "\x00" . $bytes;
}

/** Rebuilds a PEM public key from the JWK modulus/exponent. */
function google_rsa_public_key(array $key): string {
    if (empty($key['n']) || empty($key['e'])) {
        throw new RuntimeException('Invalid Google signing key');
    }

    $rsaPublicKey = google_der_sequence(
        google_der_integer(google_base64url_decode((string) $key['n']))
        . google_der_integer(google_base64url_decode((string) $key['e']))
    );
    // AlgorithmIdentifier for rsaEncryption.
    $algorithm = google_der_sequence("\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00");
    $subjectPublicKeyInfo = google_der_sequence($algorithm . google_der_bit_string($rsaPublicKey));

    return "-----BEGIN PUBLIC KEY-----\n"
        . chunk_split(base64_encode($subjectPublicKeyInfo), 64, "\n")
        . "-----END PUBLIC KEY-----\n";
}

/** Throws a user-safe message when any claim fails validation. */
function google_validate_claims(array $claims): string {
    $now = time();

    if (empty($claims['exp']) || $now >= (int) $claims['exp']) {
        throw new RuntimeException('Google sign-in expired. Please try again.');
    }
    if (!empty($claims['iat']) && (int) $claims['iat'] > $now + 300) {
        throw new RuntimeException('Google sign-in token is not valid yet.');
    }

    $issuer = (string) ($claims['iss'] ?? '');
    if (!in_array($issuer, GOOGLE_ISSUERS, true)) {
        throw new RuntimeException('Google sign-in token has an unexpected issuer.');
    }

    $audience = $claims['aud'] ?? '';
    $audiences = is_array($audience) ? $audience : [$audience];
    if (array_intersect($audiences, google_client_ids()) === []) {
        throw new RuntimeException('Google sign-in token was not issued for this app.');
    }

    $email = strtolower(trim((string) ($claims['email'] ?? '')));
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('Google did not share an email address for this account.');
    }
    if (!filter_var($claims['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
        throw new RuntimeException('Google account email is not verified.');
    }

    return $email;
}

/**
 * Verifies a Google ID token and returns the profile:
 * ['sub', 'email', 'email_verified', 'name', 'picture']
 */
function google_profile_from_id_token(string $idToken): array {
    $parts = explode('.', trim($idToken));
    if (count($parts) !== 3) {
        throw new RuntimeException('Invalid Google token');
    }
    [$rawHeader, $rawPayload, $rawSignature] = $parts;

    $header = json_decode(google_base64url_decode($rawHeader), true);
    $claims = json_decode(google_base64url_decode($rawPayload), true);
    if (!is_array($header) || !is_array($claims)) {
        throw new RuntimeException('Invalid Google token');
    }
    if (($header['alg'] ?? '') !== 'RS256') {
        throw new RuntimeException('Unsupported Google token algorithm');
    }
    $keyId = (string) ($header['kid'] ?? '');
    if ($keyId === '') {
        throw new RuntimeException('Invalid Google token');
    }

    $signature = google_base64url_decode($rawSignature);
    $signedData = $rawHeader . '.' . $rawPayload;
    $verified = false;

    // One retry with freshly fetched keys covers Google's key rotation.
    foreach ([false, true] as $forceRefresh) {
        foreach (google_signing_keys($forceRefresh) as $key) {
            if (($key['kid'] ?? '') !== $keyId) {
                continue;
            }
            $result = openssl_verify($signedData, $signature, google_rsa_public_key($key), OPENSSL_ALGO_SHA256);
            if ($result === 1) {
                $verified = true;
                break 2;
            }
        }
    }

    if (!$verified) {
        throw new RuntimeException('Google token signature could not be verified.');
    }

    $email = google_validate_claims($claims);

    return [
        'sub' => (string) ($claims['sub'] ?? ''),
        'email' => $email,
        'email_verified' => true,
        'name' => trim((string) ($claims['name'] ?? '')) ?: (strstr($email, '@', true) ?: 'Google user'),
        'picture' => (string) ($claims['picture'] ?? ''),
    ];
}

/**
 * Creates (or resumes) the user from the verified Google profile and returns
 * the same payload /auth/login returns.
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
    $session = create_user_session((int) $user['id'], 'Google Sign-In');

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
