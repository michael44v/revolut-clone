<?php
/**
 * POST /api/v1/support/chat/live-agent  { chatUid }
 *
 * The user asks for a human. The chat moves to the live agent queue, the AI
 * stops replying, and the admin panel shows the chat with an unread badge.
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
if ($chatUid === '') {
    json_error('chatUid required', 400);
}

$stmt = $conn->prepare("SELECT id, status, escalation_reason FROM support_chats WHERE chat_uid = ? AND user_id = ? LIMIT 1");
$stmt->bind_param('si', $chatUid, $user['id']);
$stmt->execute();
$chat = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$chat) {
    json_error('Chat not found', 404);
}
$chatId = (int) $chat['id'];
$alreadyAgent = live_chat_is_agent_mode((string) $chat['status'], $chat['escalation_reason'] ?? null);

if (!$alreadyAgent) {
    $stmt = $conn->prepare(
        "UPDATE support_chats SET status = 'escalated', escalated_at = NOW(), escalation_reason = ? WHERE id = ?"
    );
    $reason = LIVE_CHAT_REASON;
    $stmt->bind_param('si', $reason, $chatId);
    $stmt->execute();
    $stmt->close();

    live_chat_insert(
        $conn,
        $chatId,
        'system',
        'You are now connected to our support team. Type your message here and an agent will reply.'
    );
}

json_success('Live agent requested', [
    'chatUid' => $chatUid,
    'agentMode' => true,
    'alreadyRequested' => $alreadyAgent,
]);
