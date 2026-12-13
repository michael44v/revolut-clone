<?php
/**
 * GET /api/v1/admin/support/chats  [?markSeen=1]
 *
 * Chats for the admin "Messages" page. Live agent chats come first, then the
 * rest by latest activity. `unread` counts user messages the admin has not
 * seen yet, and `unreadTotal` feeds the sidebar badge.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/live_chat.php';

$admin = require_admin_user();
$conn = get_db_connection();

if (($_GET['markSeen'] ?? '') === '1') {
    live_chat_mark_seen($conn, (int) $admin['id']);
}
$seen = live_chat_admin_seen_at($conn, (int) $admin['id']);

$sql = "SELECT c.id, c.chat_uid, c.status, c.escalation_reason, c.created_at, c.updated_at,
               u.name AS user_name, u.email AS user_email, u.kyc_status,
               (SELECT m.content FROM support_messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
               (SELECT m.sender FROM support_messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_sender,
               (SELECT COUNT(*) FROM support_messages m WHERE m.chat_id = c.id) AS message_count,
               (SELECT COUNT(*) FROM support_messages m WHERE m.chat_id = c.id AND m.sender = 'user' AND m.created_at > ?) AS unread
        FROM support_chats c
        JOIN users u ON u.id = c.user_id
        ORDER BY (c.status = 'escalated') DESC, c.updated_at DESC, c.id DESC
        LIMIT 100";
$stmt = $conn->prepare($sql);
$stmt->bind_param('s', $seen);
$stmt->execute();
$res = $stmt->get_result();

$chats = [];
$unreadTotal = 0;
while ($r = $res->fetch_assoc()) {
    $unread = (int) $r['unread'];
    $unreadTotal += $unread;
    $chats[] = [
        'chatUid' => $r['chat_uid'],
        'status' => $r['status'],
        'agentMode' => live_chat_is_agent_mode((string) $r['status'], $r['escalation_reason'] ?? null),
        'userName' => (string) ($r['user_name'] ?? ''),
        'userEmail' => (string) ($r['user_email'] ?? ''),
        'verified' => (string) ($r['kyc_status'] ?? '') === 'verified',
        'lastMessage' => (string) ($r['last_message'] ?? ''),
        'lastSender' => (string) ($r['last_sender'] ?? ''),
        'messageCount' => (int) $r['message_count'],
        'unread' => $unread,
        'createdAt' => $r['created_at'],
        'updatedAt' => $r['updated_at'],
    ];
}
$stmt->close();

json_success('Support chats', [
    'chats' => $chats,
    'unreadTotal' => $unreadTotal,
]);
