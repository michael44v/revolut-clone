<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();
$chatUid = sanitize_string($input['chatUid'] ?? '');
if (!$chatUid) json_error('chatUid required', 400);

$stmt = $conn->prepare("SELECT id FROM support_chats WHERE chat_uid = ? AND user_id = ? LIMIT 1");
$stmt->bind_param("si", $chatUid, $user['id']);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$row) json_error('Chat not found', 404);
$chatId = (int) $row['id'];

$stmt = $conn->prepare("SELECT message_uid, sender, content, metadata_json, created_at FROM support_messages WHERE chat_id = ? ORDER BY created_at ASC, id ASC");
$stmt->bind_param("i", $chatId);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) {
    $meta = null;
    if (!empty($r['metadata_json'])) {
        $decoded = json_decode($r['metadata_json'], true);
        if (is_array($decoded)) $meta = $decoded;
    }
    $options = [];
    if (isset($meta['options']) && is_array($meta['options'])) {
        $options = $meta['options'];
    }
    unset($r['metadata_json']);
    $r['topic'] = $meta['topic'] ?? null;
    $r['options'] = $options;
    $rows[] = $r;
}
$stmt->close();
json_success('Chat history', ['messages' => $rows]);
