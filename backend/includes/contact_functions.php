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
    foreach ($rows as $row) {
        $name = (string) $row['name'];

        $lookup->bind_param("sss", $name, $name, $name);
        $lookup->execute();
        $profile = $lookup->get_result()->fetch_assoc();
        $lookup->free_result();

        $revtag = $profile['revtag'] ?? null;
        $identifier = $revtag ?: strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $name));

        $contacts[] = [
            'id' => $identifier !== '' ? $identifier : 'contact_' . count($contacts),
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

    return [
        'contacts' => $contacts,
        'totalCount' => count($contacts),
    ];
}
