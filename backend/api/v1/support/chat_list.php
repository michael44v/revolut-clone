<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/live_chat.php';

$user = require_authenticated_user();
$conn = get_db_connection();

// Chats are never deleted: every chat of this user is listed, newest first.
$stmt = $conn->prepare(
    "SELECT c.chat_uid, c.status, c.escalation_reason, c.created_at, c.updated_at,
            (SELECT COUNT(*) FROM support_messages m WHERE m.chat_id = c.id) AS message_count,
            (SELECT m2.content FROM support_messages m2 WHERE m2.chat_id = c.id ORDER BY m2.id DESC LIMIT 1) AS last_message,
            (SELECT m3.sender FROM support_messages m3 WHERE m3.chat_id = c.id ORDER BY m3.id DESC LIMIT 1) AS last_sender
     FROM support_chats c
     WHERE c.user_id = ?
     ORDER BY c.updated_at DESC, c.id DESC
     LIMIT 100"
);
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$res = $stmt->get_result();
$chats = [];
while ($r = $res->fetch_assoc()) {
    $chats[] = [
        'chatUid' => $r['chat_uid'],
        'status' => $r['status'],
        'agentMode' => live_chat_is_agent_mode((string) $r['status'], $r['escalation_reason'] ?? null),
        'createdAt' => $r['created_at'],
        'updatedAt' => $r['updated_at'],
        'messageCount' => (int) $r['message_count'],
        'lastMessage' => (string) ($r['last_message'] ?? ''),
        'lastSender' => (string) ($r['last_sender'] ?? ''),
    ];
}
$stmt->close();

json_success('Chats', ['chats' => $chats]);
