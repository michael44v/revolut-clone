<?php
/**
 * GET /api/v1/admin/support/messages?chatUid=...&afterId=...
 *
 * One conversation for the admin panel. With `afterId` only newer messages
 * come back, which keeps the 2 second poll small. Opening a chat marks the
 * unseen user messages as seen. Chat access is any admin, so a second admin
 * can still help.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/live_chat.php';

$admin = require_admin_user();
$conn = get_db_connection();

$chatUid = trim((string) ($_GET['chatUid'] ?? ''));
$afterId = (int) ($_GET['afterId'] ?? 0);
if ($chatUid === '') {
    json_error('chatUid required', 400);
}

$stmt = $conn->prepare(
    "SELECT c.id, c.chat_uid, c.status, c.escalation_reason, u.name AS user_name, u.email AS user_email, u.kyc_status
     FROM support_chats c JOIN users u ON u.id = c.user_id
     WHERE c.chat_uid = ? LIMIT 1"
);
$stmt->bind_param('s', $chatUid);
$stmt->execute();
$chat = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$chat) {
    json_error('Chat not found', 404);
}
$chatId = (int) $chat['id'];

$sql = "SELECT id, message_uid, sender, content, metadata_json, created_at FROM support_messages WHERE chat_id = ?";
if ($afterId > 0) {
    $sql .= " AND id > ?";
}
$sql .= " ORDER BY id ASC";
$stmt = $conn->prepare($sql);
if ($afterId > 0) {
    $stmt->bind_param('ii', $chatId, $afterId);
} else {
    $stmt->bind_param('i', $chatId);
}
$stmt->execute();
$res = $stmt->get_result();
$messages = [];
// Opening the chat reads the user messages. The user's own seen time tells the
// admin which agent replies the user has already read.
live_chat_mark_agent_read($conn, $chatId);
$userReadAt = live_chat_user_read_at($conn, $chatId);
while ($r = $res->fetch_assoc()) {
    $messages[] = live_chat_message_row($r, $userReadAt, date('Y-m-d H:i:s'));
}
$stmt->close();

live_chat_mark_seen($conn, (int) $admin['id']);

json_success('Conversation', [
    'chat' => [
        'chatUid' => $chat['chat_uid'],
        'status' => $chat['status'],
        'agentMode' => live_chat_is_agent_mode((string) $chat['status'], $chat['escalation_reason'] ?? null),
        'userName' => (string) ($chat['user_name'] ?? ''),
        'userEmail' => (string) ($chat['user_email'] ?? ''),
        'verified' => (string) ($chat['kyc_status'] ?? '') === 'verified',
    ],
    'messages' => $messages,
    'userReadAt' => $userReadAt,
    'unreadTotal' => live_chat_unread_for_admin($conn, (int) $admin['id']),
]);
