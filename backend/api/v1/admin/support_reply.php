<?php
/**
 * POST /api/v1/admin/support/reply  { chatUid, message }
 *
 * Sends the agent reply into the chat. The user app shows it on its next
 * poll, usually within two seconds.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/live_chat.php';
require_once __DIR__ . '/../../../includes/notification_functions.php';

$admin = require_admin_user();
$conn = get_db_connection();
$input = get_json_input();

$chatUid = trim((string) ($input['chatUid'] ?? ''));
$message = trim((string) ($input['message'] ?? ''));
if ($chatUid === '') {
    json_error('chatUid required', 400);
}
if ($message === '') {
    json_error('Write a message first', 400);
}
if (mb_strlen($message) > 4000) {
    json_error('The message must be 4000 characters or less', 400);
}

$stmt = $conn->prepare("SELECT id, user_id, status, escalation_reason FROM support_chats WHERE chat_uid = ? LIMIT 1");
$stmt->bind_param('s', $chatUid);
$stmt->execute();
$chat = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$chat) {
    json_error('Chat not found', 404);
}

// A reply by a human always puts the chat in live agent mode, so the AI stops
// answering and the user app shows the support agent label.
$stmt = $conn->prepare(
    "UPDATE support_chats SET status = 'escalated', escalation_reason = ?,
            escalated_at = COALESCE(escalated_at, NOW()) WHERE id = ?"
);
$reason = LIVE_CHAT_REASON;
$stmt->bind_param('si', $reason, $chat['id']);
$stmt->execute();
$stmt->close();

$saved = live_chat_insert($conn, (int) $chat['id'], 'assistant', $message, ['agent' => true]);

// Tell the user about the reply on their phone, and keep it in the app's
// notification list. A short preview only.
$preview = mb_strlen($message) > 120 ? mb_substr($message, 0, 117) . '...' : $message;
try {
    create_notification(
        (int) $chat['user_id'],
        'support',
        'Support agent',
        $preview,
        'MessageCircle',
        ['chatUid' => $chatUid, 'sound' => 'default']
    );
} catch (Throwable $e) {
    // A failed notification must not stop the reply.
}

json_success('Reply sent', [
    'chatUid' => $chatUid,
    'message' => $saved,
]);
