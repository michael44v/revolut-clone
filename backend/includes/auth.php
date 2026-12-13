<?php
/**
 * Procedural Authentication & Authorization helpers
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/app.php';
require_once __DIR__ . '/jwt.php';
require_once __DIR__ . '/response.php';
require_once __DIR__ . '/totp_functions.php';
require_once __DIR__ . '/user_status.php';

function get_auth_bearer_token(): ?string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!$header && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }

    if (preg_match('/Bearer\s(\S+)/', $header, $matches)) {
        return $matches[1];
    }
    return null;
}

function require_authenticated_user(): array {
    $token = get_auth_bearer_token();
    if (!$token) {
        json_error('Authorization token required', 401);
    }

    $appConfig = require __DIR__ . '/../config/app.php';
    $payload = jwt_verify($token, $appConfig['jwt_secret']);

    if (!$payload || empty($payload['sub'])) {
        json_error('Invalid or expired authorization token', 401);
    }

    $userId = (int) $payload['sub'];
    $conn = get_db_connection();

    $stmt = $conn->prepare("SELECT id, user_uid, name, email, phone, avatar_url, revtag, kyc_status, tier, is_demo, is_admin FROM users WHERE id = ? LIMIT 1");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $res = $stmt->get_result();
    $user = $res->fetch_assoc();
    $stmt->close();

    if (!$user) {
        json_error('User account does not exist or has been disabled', 401);
    }

    // Admins can suspend an account from the admin panel; every authenticated
    // call from that device is refused from then on.
    if (user_is_suspended($conn, $userId)) {
        json_error('Your account has been suspended. Please contact support.', 403);
    }

    return $user;
}

function require_admin_user(): array {
    $user = require_authenticated_user();
    if (empty($user['is_admin'])) {
        json_error('Admin access required', 403);
    }
    return $user;
}

function create_user_session(int $userId, string $deviceName = 'Mobile App'): array {
    $appConfig = require __DIR__ . '/../config/app.php';
    $conn = get_db_connection();

    $accessToken = jwt_generate([
        'sub' => $userId,
        'type' => 'access'
    ], $appConfig['jwt_secret'], $appConfig['jwt_expiry']);

    $rawRefreshToken = bin2hex(random_bytes(32));
    $refreshTokenHash = hash('sha256', $rawRefreshToken);
    $expiresAt = date('Y-m-d H:i:s', time() + $appConfig['refresh_expiry']);
    $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';

    $stmt = $conn->prepare("INSERT INTO user_sessions (user_id, refresh_token_hash, device_name, ip_address, expires_at) VALUES (?, ?, ?, ?, ?)");
    $stmt->bind_param("issss", $userId, $refreshTokenHash, $deviceName, $ip, $expiresAt);
    $stmt->execute();
    $stmt->close();

    return [
        'access_token' => $accessToken,
        'refresh_token' => $rawRefreshToken,
        'expires_in' => $appConfig['jwt_expiry']
    ];
}

function revoke_user_sessions(int $userId): void {
    $conn = get_db_connection();
    $stmt = $conn->prepare("UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $stmt->close();
}

function user_2fa_enabled(int $userId): bool {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT enabled FROM user_2fa WHERE user_id = ? LIMIT 1");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return (bool) ($row['enabled'] ?? 0);
}

function user_2fa_secret(int $userId): ?string {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT secret FROM user_2fa WHERE user_id = ? AND enabled = 1 LIMIT 1");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $row['secret'] ?? null;
}

function verify_user_totp_code(int $userId, string $code): bool {
    $secret = user_2fa_secret($userId);
    if (!$secret) return false;
    if (!function_exists('totp_verify')) {
        require_once __DIR__ . '/totp_functions.php';
    }
    return totp_verify($secret, $code);
}

function user_last_auth_at(int $userId): ?string {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT last_auth_at FROM users WHERE id = ? LIMIT 1");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $row['last_auth_at'] ?? null;
}

function update_last_auth_at(int $userId): void {
    $conn = get_db_connection();
    $stmt = $conn->prepare("UPDATE users SET last_auth_at = NOW() WHERE id = ?");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $stmt->close();
}

const AUTH_2FA_TICKET_TTL = 300;

/**
 * Short-lived ticket for the second step of a login that needs the
 * Authenticator code (SMS OTP login and Google sign-in). Only its hash is
 * stored, it expires in 5 minutes and it works once. The table is created on
 * demand so a plain FTP deploy needs no migration step.
 */
function auth_2fa_ensure_table(): void
{
    $conn = get_db_connection();
    $conn->query(
        "CREATE TABLE IF NOT EXISTS auth_2fa_tickets (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            ticket_hash CHAR(64) NOT NULL,
            user_id INT UNSIGNED NOT NULL,
            expires_at DATETIME NOT NULL,
            used_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_2fa_ticket (ticket_hash),
            KEY idx_2fa_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
}

/** Stores a ticket and returns the plain value for the app. */
function auth_2fa_create_ticket(int $userId): string
{
    auth_2fa_ensure_table();
    $conn = get_db_connection();
    $conn->query("DELETE FROM auth_2fa_tickets WHERE created_at < (NOW() - INTERVAL 1 DAY)");

    $ticket = bin2hex(random_bytes(32));
    $hash = hash('sha256', $ticket);
    $expires = date('Y-m-d H:i:s', time() + AUTH_2FA_TICKET_TTL);
    $stmt = $conn->prepare("INSERT INTO auth_2fa_tickets (ticket_hash, user_id, expires_at) VALUES (?,?,?)");
    if (!$stmt) {
        throw new RuntimeException('Could not start the two-step check. Please sign in again.');
    }
    $stmt->bind_param('sis', $hash, $userId, $expires);
    $stmt->execute();
    $stmt->close();
    return $ticket;
}

/**
 * Claims a ticket once and returns its user_id, or null.
 */
function auth_2fa_consume_ticket(string $ticket): ?int
{
    $ticket = trim($ticket);
    if ($ticket === '' || !preg_match('/^[a-f0-9]{64}$/i', $ticket)) {
        return null;
    }
    auth_2fa_ensure_table();
    $conn = get_db_connection();
    $hash = hash('sha256', $ticket);

    $stmt = $conn->prepare(
        "SELECT id, user_id FROM auth_2fa_tickets
         WHERE ticket_hash = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1"
    );
    $stmt->bind_param('s', $hash);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$row) {
        return null;
    }

    $claim = $conn->prepare("UPDATE auth_2fa_tickets SET used_at = NOW() WHERE id = ? AND used_at IS NULL");
    $claim->bind_param('i', $row['id']);
    $claim->execute();
    $claimed = $claim->affected_rows === 1;
    $claim->close();

    return $claimed ? (int) $row['user_id'] : null;
}

/** The user + token payload every login endpoint returns. */
function auth_login_payload(array $user): array
{
    update_last_auth_at((int) $user['id']);
    $session = create_user_session((int) $user['id']);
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
            'createdAt' => date('c', strtotime((string) ($user['created_at'] ?? 'now'))),
        ],
        'token' => $session['access_token'],
        'refreshToken' => $session['refresh_token'],
    ];
}

function user_requires_2fa(int $userId): bool {
    if (!user_2fa_enabled($userId)) return false;
    $last = user_last_auth_at($userId);
    if (!$last) return true;
    return (time() - strtotime($last)) > 600;
}
