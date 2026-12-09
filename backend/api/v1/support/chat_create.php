<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/support_catalog.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$chatUid = 'chat_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO support_chats (chat_uid, user_id, status) VALUES (?,?,?)");
$status = 'open';
$stmt->bind_param("sis", $chatUid, $user['id'], $status);
$stmt->execute();
$stmt->close();
$chatId = (int) $conn->insert_id;

// The app shows the topic buttons itself, so the greeting needs no catalog.
$name = trim((string) ($user['name'] ?? ($user['full_name'] ?? '')));
$firstName = $name !== '' ? explode(' ', $name)[0] : '';
$greeting = 'Hi' . ($firstName !== '' ? ' ' . $firstName : '') . '! I am your AI support assistant.'
    . ' Pick the topic that matches your issue and I will show you the next steps.';
$options = [];
$metadata = json_encode(['topic' => null, 'options' => $options], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

$msgUid = 'msg_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO support_messages (message_uid, chat_id, sender, content, metadata_json) VALUES (?,?,?,?,?)");
$sender = 'assistant';
$stmt->bind_param("sisss", $msgUid, $chatId, $sender, $greeting, $metadata);
$stmt->execute();
$stmt->close();

json_success('Chat created', [
    'chatUid' => $chatUid,
    'message' => [
        'sender' => 'assistant',
        'content' => $greeting,
        'topic' => null,
        'options' => $options,
    ],
]);
