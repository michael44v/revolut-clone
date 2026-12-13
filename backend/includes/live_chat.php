<?php
/**
 * Live support chat helpers.
 *
 * A chat becomes a live chat when the user taps "Chat with a live agent".
 * The app marks it with status = escalated and escalation_reason = live_agent,
 * so the AI stops answering and a human replies from the admin panel.
 *
 * No new columns are needed: the admin "unread" count comes from a last-seen
 * timestamp per admin, stored in app_config.
 */

const LIVE_CHAT_REASON = 'live_agent';

/** True when a chat waits for, or is in, a conversation with a human. */
function live_chat_is_agent_mode(string $status, ?string $reason): bool
{
    return $status === 'escalated' && (string) $reason === LIVE_CHAT_REASON;
}

function live_chat_seen_key(int $adminId): string
{
    return 'ADMIN_CHAT_SEEN_' . $adminId;
}

/** Timestamp up to which this admin has already seen user messages. */
function live_chat_admin_seen_at(mysqli $conn, int $adminId): string
{
    $key = live_chat_seen_key($adminId);
    $stmt = $conn->prepare("SELECT config_value FROM app_config WHERE config_key = ? LIMIT 1");
    $stmt->bind_param('s', $key);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    $value = trim((string) ($row['config_value'] ?? ''));
    return $value !== '' ? $value : '1970-01-01 00:00:00';
}

/** Marks every user message up to now as seen for this admin. */
function live_chat_mark_seen(mysqli $conn, int $adminId): void
{
    $key = live_chat_seen_key($adminId);
    // Two seconds in the future, so the next poll does not re-mark a message
    // that arrived in the same second as the last one read.
    $now = date('Y-m-d H:i:s', time() + 2);
    $stmt = $conn->prepare(
        "INSERT INTO app_config (config_key, config_value) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE config_value = VALUES(config_value)"
    );
    if (!$stmt) {
        return;
    }
    $stmt->bind_param('ss', $key, $now);
    $stmt->execute();
    $stmt->close();
}

/** Number of user messages this admin has not seen yet. */
function live_chat_unread_for_admin(mysqli $conn, int $adminId): int
{
    $seen = live_chat_admin_seen_at($conn, $adminId);
    $stmt = $conn->prepare(
        "SELECT COUNT(*) AS n FROM support_messages m
         JOIN support_chats c ON c.id = m.chat_id
         WHERE m.sender = 'user' AND m.created_at > ?"
    );
    if (!$stmt) {
        return 0;
    }
    $stmt->bind_param('s', $seen);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return (int) ($row['n'] ?? 0);
}

/** Unread user messages in one chat for this admin. */
function live_chat_unread_in_chat(mysqli $conn, int $chatId, string $seenAt): int
{
    $stmt = $conn->prepare(
        "SELECT COUNT(*) AS n FROM support_messages
         WHERE chat_id = ? AND sender = 'user' AND created_at > ?"
    );
    if (!$stmt) {
        return 0;
    }
    $stmt->bind_param('is', $chatId, $seenAt);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return (int) ($row['n'] ?? 0);
}

/**
 * Stores a chat message.
 *
 * @param array<string, mixed>|null $meta
 * @return array{id:int, message_uid:string, sender:string, content:string, createdAt:string}
 */
function live_chat_insert(mysqli $conn, int $chatId, string $sender, string $content, ?array $meta = null): array
{
    $uid = 'msg_' . bin2hex(random_bytes(8));
    $json = $meta !== null ? json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;
    $stmt = $conn->prepare(
        "INSERT INTO support_messages (message_uid, chat_id, sender, content, metadata_json) VALUES (?,?,?,?,?)"
    );
    $stmt->bind_param('sisss', $uid, $chatId, $sender, $content, $json);
    $stmt->execute();
    $id = (int) $conn->insert_id;
    $stmt->close();

    $touch = $conn->prepare("UPDATE support_chats SET updated_at = NOW() WHERE id = ?");
    $touch->bind_param('i', $chatId);
    $touch->execute();
    $touch->close();

    return [
        'id' => $id,
        'message_uid' => $uid,
        'sender' => $sender,
        'content' => $content,
        'createdAt' => date('c'),
    ];
}

/** Shapes one support_messages row for the API. */
function live_chat_message_row(array $row): array
{
    $meta = null;
    if (!empty($row['metadata_json'])) {
        $decoded = json_decode((string) $row['metadata_json'], true);
        if (is_array($decoded)) {
            $meta = $decoded;
        }
    }
    return [
        'id' => (int) $row['id'],
        'message_uid' => $row['message_uid'],
        'sender' => $row['sender'],
        'content' => $row['content'],
        'agent' => !empty($meta['agent']),
        'topic' => $meta['topic'] ?? null,
        'options' => isset($meta['options']) && is_array($meta['options']) ? $meta['options'] : [],
        'createdAt' => $row['created_at'],
    ];
}
