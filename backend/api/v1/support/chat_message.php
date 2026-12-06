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
$message = sanitize_string($input['message'] ?? '');
if (!$chatUid || $message === '') json_error('chatUid and message required', 400);

$stmt = $conn->prepare("SELECT id, status FROM support_chats WHERE chat_uid = ? AND user_id = ? LIMIT 1");
$stmt->bind_param("si", $chatUid, $user['id']);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$row) json_error('Chat not found', 404);
$chatId = (int) $row['id'];

// store user message
$msgUid = 'msg_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO support_messages (message_uid, chat_id, sender, content) VALUES (?,?,?,?)");
$sender = 'user';
$stmt->bind_param("siss", $msgUid, $chatId, $sender, $message);
$stmt->execute();
$stmt->close();

// escalation detection
$lower = strtolower($message);
$sensitive = ['fraud','locked account','stolen','unauthorized','scam','chargeback'];
$escalate = false;
foreach ($sensitive as $kw) {
    if (strpos($lower, $kw) !== false) { $escalate = true; break; }
}

// phone from config
$stmt = $conn->prepare("SELECT config_value FROM app_config WHERE config_key = 'SUPPORT_PHONE_NUMBER' LIMIT 1");
$stmt->execute();
$phoneRow = $stmt->get_result()->fetch_assoc();
$stmt->close();
$phone = $phoneRow['config_value'] ?? '';

$assistantReply = '';
if ($escalate) {
    $assistantReply = "I'm escalating this to a human agent. Please call support at {$phone}.";
    $stmt = $conn->prepare("UPDATE support_chats SET status = 'escalated', escalated_at = NOW(), escalation_reason = ? WHERE id = ?");
    $reason = $message;
    $stmt->bind_param("si", $reason, $chatId);
    $stmt->execute();
    $stmt->close();
} else {
    // LLM proxy (OpenAI-compatible). API key from env.
    $apiKey = getenv('OPENAI_API_KEY') ?: (getenv('LLM_API_KEY') ?: '');
    $endpoint = getenv('LLM_API_URL') ?: 'https://freebuff.com/api/v1/paid/chat/completions';
    $model = getenv('LLM_MODEL') ?: 'gpt-4o-mini';

    $payload = [
        'model' => $model,
        'messages' => [
            ['role' => 'system', 'content' => 'You are a helpful customer support assistant for a fintech app. Answer questions about features, FAQs, and guide users. Never reveal secrets.'],
            ['role' => 'user', 'content' => $message],
        ],
    ];
    if ($apiKey !== '') {
        $ch = curl_init($endpoint);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json', 'Authorization: Bearer ' . $apiKey]);
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
        curl_setopt($ch, CURLOPT_TIMEOUT, 30);
        $resp = curl_exec($ch);
        $http = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($resp && $http >= 200 && $http < 300) {
            $data = json_decode($resp, true);
            $assistantReply = $data['choices'][0]['message']['content'] ?? '';
        }
    }
    if ($assistantReply === '') {
        $assistantReply = "I'm here to help. Could you provide more details? For urgent issues call {$phone}.";
    }
}

// store assistant message
$msgUid2 = 'msg_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO support_messages (message_uid, chat_id, sender, content) VALUES (?,?,?,?)");
$sender2 = 'assistant';
$stmt->bind_param("siss", $msgUid2, $chatId, $sender2, $assistantReply);
$stmt->execute();
$stmt->close();

json_success('Reply', ['reply' => $assistantReply, 'escalated' => $escalate, 'phone' => $phone]);
EOF
echo done