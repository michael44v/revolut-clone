<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$chatUid = 'chat_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO support_chats (chat_uid, user_id, status) VALUES (?,?,?)");
$status = 'open';
$stmt->bind_param("sis", $chatUid, $user['id'], $status);
$stmt->execute();
$stmt->close();
json_success('Chat created', ['chatUid' => $chatUid]);
