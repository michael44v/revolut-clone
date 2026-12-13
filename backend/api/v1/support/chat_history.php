<?php
/**
 * POST /api/v1/support/chat/history  { chatUid, afterId? }
 *
 * Returns the chat messages in order. With `afterId` only the newer messages
 * come back, so the app can poll a live chat every few seconds cheaply.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/live_chat.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();
$chatUid = sanitize_string($input['chatUid'] ?? '');
$afterId = (int) ($input['afterId'] ?? 0);
if (!$chatUid) json_error('chatUid required', 400);

$stmt = $conn->prepare("SELECT id, status, escalation_reason FROM support_chats WHERE chat_uid = ? AND user_id = ? LIMIT 1");
$stmt->bind_param("si", $chatUid, $user['id']);
$stmt->execute();
$chat = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$chat) json_error('Chat not found', 404);
$chatId = (int) $chat['id'];
$agentMode = live_chat_is_agent_mode((string) $chat['status'], $chat['escalation_reason'] ?? null);

$sql = "SELECT id, message_uid, sender, content, metadata_json, created_at FROM support_messages WHERE chat_id = ?";
if ($afterId > 0) {
    $sql .= " AND id > ?";
}
$sql .= " ORDER BY id ASC";
$stmt = $conn->prepare($sql);
if ($afterId > 0) {
    $stmt->bind_param("ii", $chatId, $afterId);
} else {
    $stmt->bind_param("i", $chatId);
}
// The user reads the chat on every history call and on every poll, so the
// support team sees "Read" and the user gets read receipts on own messages.
live_chat_mark_user_read($conn, $chatId);
$agentReadAt = live_chat_agent_read_at($conn, $chatId);

$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) {
    $rows[] = live_chat_message_row($r, date('Y-m-d H:i:s'), $agentReadAt);
}
$stmt->close();

json_success('Chat history', [
    'messages' => $rows,
    'agentMode' => $agentMode,
    'status' => $chat['status'],
    'agentReadAt' => $agentReadAt,
]);
