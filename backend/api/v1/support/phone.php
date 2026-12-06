<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$stmt = $conn->prepare("SELECT config_value FROM app_config WHERE config_key = 'SUPPORT_PHONE_NUMBER' LIMIT 1");
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
$phone = $row['config_value'] ?? '';
json_success('Support phone', ['phone' => $phone]);
EOF
cat > backend/api/v1/support/chat_create.php <<'EOF'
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
EOF
cat > backend/api/v1/support/chat_history.php <<'EOF'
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

$stmt = $conn->prepare("SELECT message_uid, sender, content, created_at FROM support_messages WHERE chat_id = ? ORDER BY created_at ASC");
$stmt->bind_param("i", $chatId);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) $rows[] = $r;
$stmt->close();
json_success('Chat history', ['messages' => $rows]);
EOF
echo done