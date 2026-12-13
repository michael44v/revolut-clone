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

/** Reads a stored timestamp, or the epoch when it is still empty. */
function live_chat_seen_value(mysqli $conn, string $key): string
{
    $stmt = $conn->prepare("SELECT config_value FROM app_config WHERE config_key = ? LIMIT 1");
    if (!$stmt) {
        return '1970-01-01 00:00:00';
    }
    $stmt->bind_param('s', $key);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    $value = trim((string) ($row['config_value'] ?? ''));
    return $value !== '' ? $value : '1970-01-01 00:00:00';
}

/** Saves a seen timestamp. */
function live_chat_set_seen(mysqli $conn, string $key): void
{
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

/** Timestamp up to which this admin has already seen user messages. */
function live_chat_admin_seen_at(mysqli $conn, int $adminId): string
{
    return live_chat_seen_value($conn, live_chat_seen_key($adminId));
}

/** Marks every user message up to now as seen for this admin. */
function live_chat_mark_seen(mysqli $conn, int $adminId): void
{
    live_chat_set_seen($conn, live_chat_seen_key($adminId));
}

/** Timestamp up to which the support team has read one chat. */
function live_chat_agent_read_at(mysqli $conn, int $chatId): string
{
    return live_chat_seen_value($conn, 'CHAT_AGENT_READ_' . $chatId);
}

/** The support team opened this chat, so the user's messages are read. */
function live_chat_mark_agent_read(mysqli $conn, int $chatId): void
{
    live_chat_set_seen($conn, 'CHAT_AGENT_READ_' . $chatId);
}

/** Timestamp up to which the user has read one chat. */
function live_chat_user_read_at(mysqli $conn, int $chatId): string
{
    return live_chat_seen_value($conn, 'CHAT_USER_READ_' . $chatId);
}

/** The user has this chat open, so the agent replies are read. */
function live_chat_mark_user_read(mysqli $conn, int $chatId): void
{
    live_chat_set_seen($conn, 'CHAT_USER_READ_' . $chatId);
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

/**
 * Shapes one support_messages row for the API.
 *
 * `read` tells the app whether the other side has read this message: the
 * support team for a user message, the user for an agent reply.
 */
function live_chat_message_row(array $row, string $userReadAt = '', string $agentReadAt = ''): array
{
    $meta = null;
    if (!empty($row['metadata_json'])) {
        $decoded = json_decode((string) $row['metadata_json'], true);
        if (is_array($decoded)) {
            $meta = $decoded;
        }
    }
    $sender = (string) ($row['sender'] ?? '');
    $createdAt = (string) ($row['created_at'] ?? '');
    $read = false;
    if ($sender === 'user' && $agentReadAt !== '') {
        $read = $createdAt <= $agentReadAt;
    } elseif ($sender === 'assistant' && $userReadAt !== '') {
        $read = $createdAt <= $userReadAt;
    }

    return [
        'id' => (int) $row['id'],
        'message_uid' => $row['message_uid'],
        'sender' => $sender,
        'content' => $row['content'],
        'read' => $read,
        'agent' => !empty($meta['agent']),
        'topic' => $meta['topic'] ?? null,
        'options' => isset($meta['options']) && is_array($meta['options']) ? $meta['options'] : [],
        'createdAt' => $row['created_at'],
    ];
}
