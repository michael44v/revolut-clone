<?php
/**
 * Google sign-in handoff tokens.
 *
 * The OAuth callback lands in the user's browser, so the app JWT must not be
 * put in the redirect URL (it would end up in history, logs and Referer
 * headers). Instead the callback stores the session under a short-lived,
 * single-use token and the app exchanges that token for the session once.
 */

define('GOOGLE_HANDOFF_TTL', 300);

function google_handoff_dir(): string {
    $dir = sys_get_temp_dir() . '/fintech_google_handoff';
    if (!is_dir($dir)) {
        @mkdir($dir, 0777, true);
    }
    return $dir;
}

function google_handoff_store(string $token, array $session): void {
    $file = google_handoff_dir() . '/' . hash('sha256', $token) . '.json';
    @file_put_contents($file, json_encode(['created' => time(), 'session' => $session]));
    @chmod($file, 0600);
}

/**
 * Returns the stored session and deletes it, so a token can only be used once.
 */
function google_handoff_take(string $token): ?array {
    if ($token === '') return null;
    $file = google_handoff_dir() . '/' . hash('sha256', $token) . '.json';
    if (!is_file($file)) return null;

    $raw = @file_get_contents($file);
    @unlink($file);
    $decoded = json_decode((string) $raw, true);
    if (!is_array($decoded) || !isset($decoded['session'])) return null;
    if (time() - (int) ($decoded['created'] ?? 0) > GOOGLE_HANDOFF_TTL) return null;

    return $decoded['session'];
}
