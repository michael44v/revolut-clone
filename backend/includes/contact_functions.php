<?php
/**
 * Procedural Recent Contacts
 *
 * Recent contacts are real counterparties taken from the transaction ledger,
 * enriched with public profile data when the counterparty is a registered user.
 */

require_once __DIR__ . '/../config/database.php';

function contact_initials(string $name): string {
    $parts = preg_split('/\s+/', trim($name));
    $initials = '';
    foreach ($parts as $part) {
        if ($part === '') continue;
        $initials .= strtoupper(substr($part, 0, 1));
        if (strlen($initials) >= 2) break;
    }
    return $initials !== '' ? $initials : '?';
}

function get_recent_contacts(int $userId, int $limit = 8): array {
    $conn = get_db_connection();

    $stmt = $conn->prepare(
        "SELECT counterparty_name AS name,
                MAX(created_at) AS last_interaction,
                COUNT(*) AS transaction_count
         FROM transactions
         WHERE user_id = ? AND counterparty_name IS NOT NULL AND counterparty_name <> ''
         GROUP BY counterparty_name
         ORDER BY last_interaction DESC
         LIMIT ?"
    );
    $stmt->bind_param("ii", $userId, $limit);
    $stmt->execute();
    $res = $stmt->get_result();

    $rows = [];
    while ($row = $res->fetch_assoc()) {
        $rows[] = $row;
    }
    $stmt->close();

    $lookup = $conn->prepare("SELECT name, user_uid, revtag, avatar_url FROM users WHERE revtag = ? OR email = ? OR name = ? LIMIT 1");

    $contacts = [];
    $indexByIdentifier = [];

    foreach ($rows as $row) {
        $name = (string) $row['name'];

        $lookup->bind_param("sss", $name, $name, $name);
        $lookup->execute();
        $profile = $lookup->get_result()->fetch_assoc();
        $lookup->free_result();

        $revtag = $profile['revtag'] ?? null;
        $identifier = $revtag ?: strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $name));

        if ($identifier === '') {
            $identifier = 'contact_' . count($contacts);
        }

        // Several ledger names can resolve to the same person (e.g. a revtag
        // and a display name). Merge them so ids stay unique for list keys.
        if (isset($indexByIdentifier[$identifier])) {
            $contacts[$indexByIdentifier[$identifier]]['transactionCount'] += (int) $row['transaction_count'];
            continue;
        }

        $indexByIdentifier[$identifier] = count($contacts);

        $contacts[] = [
            'id' => $identifier,
            'name' => $profile['name'] ?? $name,
            'revtag' => $revtag,
            'avatar' => $profile['avatar_url'] ?? null,
            'initials' => contact_initials($profile['name'] ?? $name),
            'isRegistered' => (bool) $profile,
            'transactionCount' => (int) $row['transaction_count'],
            'lastInteraction' => date('c', strtotime($row['last_interaction'])),
        ];
    }
    $lookup->close();

    // Trim after merging so a duplicate pair never pushes out a distinct contact.
    $contacts = array_slice($contacts, 0, $limit);

    return [
        'contacts' => $contacts,
        'totalCount' => count($contacts),
    ];
}

/**
 * Most recent recipients the user sent money or crypto to, newest first.
 * Only revtag destinations are returned so the app can offer one-tap reuse.
 */
function get_recent_sent_contacts(int $userId, int $limit = 3): array {
    $conn = get_db_connection();

    // Debit rows are money/crypto the user actually sent (crypto receives and
    // exchanges are credit/exchange rows). Fetch a few extra because some
    // historical destinations may no longer resolve to a user.
    $fetchLimit = max($limit * 5, 10);
    $stmt = $conn->prepare(
        "SELECT counterparty_name AS name, MAX(created_at) AS last_interaction
         FROM transactions
         WHERE user_id = ? AND type = 'debit' AND counterparty_name IS NOT NULL AND counterparty_name <> ''
         GROUP BY counterparty_name
         ORDER BY last_interaction DESC
         LIMIT ?"
    );
    $stmt->bind_param("ii", $userId, $fetchLimit);
    $stmt->execute();
    $res = $stmt->get_result();

    $rows = [];
    while ($row = $res->fetch_assoc()) {
        $rows[] = $row;
    }
    $stmt->close();

    $lookup = $conn->prepare("SELECT name, revtag, avatar_url FROM users WHERE revtag = ? OR revtag = ? OR email = ? OR name = ? LIMIT 1");

    $contacts = [];
    foreach ($rows as $row) {
        $tag = (string) $row['name'];
        $normalized = ltrim(trim($tag), '@');
        $withAt = '@' . $normalized;

        $lookup->bind_param("ssss", $tag, $withAt, $tag, $tag);
        $lookup->execute();
        $profile = $lookup->get_result()->fetch_assoc();
        $lookup->free_result();

        // Skip destinations that no longer belong to a user (deleted accounts).
        if (!$profile) {
            continue;
        }

        $contacts[] = [
            'tag' => $profile['revtag'] ?: $withAt,
            'name' => $profile['name'] ?: $normalized,
            'avatar' => $profile['avatar_url'] ?? null,
            'initials' => contact_initials($profile['name'] ?: $normalized),
            'lastInteraction' => date('c', strtotime($row['last_interaction'])),
        ];
    }
    $lookup->close();

    $contacts = array_slice($contacts, 0, $limit);

    return [
        'contacts' => $contacts,
        'totalCount' => count($contacts),
    ];
}
