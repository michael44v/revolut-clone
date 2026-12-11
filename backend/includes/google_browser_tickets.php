<?php
/**
 * One-time tickets for the browser Google sign-in.
 *
 * Flow:
 *   1. The phone opens a real browser tab (Chrome) on google_browser.php.
 *   2. Google posts a signed ID token to google_browser_callback.php.
 *   3. The callback verifies the token and stores the profile in a ticket.
 *   4. The browser returns to the app with `revolut://auth-callback?ticket=...`.
 *   5. The app posts the ticket to /auth/google/browser-complete and gets a
 *      normal session.
 *
 * The ticket is random, hashed at rest, valid for 5 minutes and usable once,
 * so a token never travels in a URL that another app could read.
 */

const GOOGLE_BROWSER_TICKET_TTL = 300;

require_once __DIR__ . '/../config/database.php';

/** Creates the ticket table when the deploy has not run the SQL migration. */
function google_browser_ensure_table(mysqli $conn): void
{
    $conn->query(
        "CREATE TABLE IF NOT EXISTS google_login_tickets (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            ticket_hash CHAR(64) NOT NULL,
            profile_json TEXT NOT NULL,
            expires_at DATETIME NOT NULL,
            used_at DATETIME NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_ticket_hash (ticket_hash),
            KEY idx_created_at (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
}

function google_browser_hash_ticket(string $ticket): string
{
    return hash('sha256', $ticket);
}

/**
 * Stores a verified Google profile and returns the plain ticket for the app.
 * Only the hash is written to the database.
 */
function google_browser_create_ticket(array $profile): string
{
    $conn = get_db_connection();
    google_browser_ensure_table($conn);

    // Keep the table small; nothing older than a day is usable anyway.
    $conn->query("DELETE FROM google_login_tickets WHERE created_at < (NOW() - INTERVAL 1 DAY)");

    $ticket = bin2hex(random_bytes(32));
    $hash = google_browser_hash_ticket($ticket);
    $json = json_encode($profile, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $expires = date('Y-m-d H:i:s', time() + GOOGLE_BROWSER_TICKET_TTL);

    $stmt = $conn->prepare(
        "INSERT INTO google_login_tickets (ticket_hash, profile_json, expires_at) VALUES (?, ?, ?)"
    );
    if (!$stmt) {
        throw new RuntimeException('Could not start Google sign-in. Please try again.');
    }
    $stmt->bind_param('sss', $hash, $json, $expires);
    $stmt->execute();
    $stmt->close();

    return $ticket;
}

/**
 * Consumes a ticket once and returns the stored profile.
 * Throws a user-safe message when the ticket is unknown, used or expired.
 */
function google_browser_consume_ticket(string $ticket): array
{
    $ticket = trim($ticket);
    if ($ticket === '' || !preg_match('/^[a-f0-9]{64}$/i', $ticket)) {
        throw new RuntimeException('This Google sign-in link is not valid. Please try again.');
    }

    $conn = get_db_connection();
    google_browser_ensure_table($conn);

    $hash = google_browser_hash_ticket($ticket);
    $stmt = $conn->prepare(
        "SELECT id, profile_json FROM google_login_tickets
         WHERE ticket_hash = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1"
    );
    $stmt->bind_param('s', $hash);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        throw new RuntimeException('This Google sign-in expired. Please sign in with Google again.');
    }

    // Claim it: a second claim finds used_at set and fails.
    $claim = $conn->prepare("UPDATE google_login_tickets SET used_at = NOW() WHERE id = ? AND used_at IS NULL");
    $claim->bind_param('i', $row['id']);
    $claim->execute();
    $claimed = $claim->affected_rows === 1;
    $claim->close();

    if (!$claimed) {
        throw new RuntimeException('This Google sign-in was already used. Please try again.');
    }

    $profile = json_decode((string) $row['profile_json'], true);
    if (!is_array($profile) || empty($profile['email'])) {
        throw new RuntimeException('This Google sign-in is not valid. Please try again.');
    }

    return $profile;
}
