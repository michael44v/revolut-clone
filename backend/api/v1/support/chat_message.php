<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/support_catalog.php';
require_once __DIR__ . '/../../../includes/live_chat.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$chatUid = sanitize_string($input['chatUid'] ?? '');
$message = sanitize_string($input['message'] ?? '');
$topicId = sanitize_string($input['topicId'] ?? '');
$topicGiven = $topicId !== '';
if (!$chatUid || $message === '') json_error('chatUid and message required', 400);

$stmt = $conn->prepare("SELECT id, status, escalation_reason FROM support_chats WHERE chat_uid = ? AND user_id = ? LIMIT 1");
$stmt->bind_param("si", $chatUid, $user['id']);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$row) json_error('Chat not found', 404);
$chatId = (int) $row['id'];

// A live agent chat is not answered by the AI. The message is stored, the
// admin panel gets an unread badge, and the agent replies in their own time.
if (live_chat_is_agent_mode((string) $row['status'], $row['escalation_reason'] ?? null)) {
    $saved = live_chat_insert($conn, $chatId, 'user', $message);
    json_success('Message sent to the support team', [
        'reply' => '',
        'agentMode' => true,
        'escalated' => true,
        'message' => $saved,
        'topic' => null,
        'options' => [],
    ]);
}

$details = support_contact_details($conn);

// Store the user message.
$msgUid = 'msg_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO support_messages (message_uid, chat_id, sender, content) VALUES (?,?,?,?)");
$sender = 'user';
$stmt->bind_param("siss", $msgUid, $chatId, $sender, $message);
$stmt->execute();
$stmt->close();

// Escalation detection.
$lower = strtolower($message);
$sensitive = ['fraud', 'locked account', 'stolen', 'unauthorized', 'scam', 'chargeback'];
$escalate = false;
foreach ($sensitive as $kw) {
    if (strpos($lower, $kw) !== false) { $escalate = true; break; }
}

// A tapped topic button always answers with that topic's catalog.
$topic = $topicGiven ? support_find_topic($topicId) : null;
if (!$topic) {
    $detected = support_detect_topic($message);
    if ($detected !== null) {
        $topicId = $detected;
        $topic = support_find_topic($detected);
    } else {
        $topicId = '';
    }
}

$contactLine = support_contact_line($details);

// Only a known topic returns a catalog. Other messages keep the topic buttons
// that the app always shows, so nothing is duplicated in the chat.
$options = $topic !== null ? support_options_with_topic($topic['options'], $topicId) : [];

$assistantReply = '';
if ($escalate) {
    $assistantReply = "I'm escalating this to a human agent. Just a moment.";
    $stmt = $conn->prepare("UPDATE support_chats SET status = 'escalated', escalated_at = NOW(), escalation_reason = ? WHERE id = ?");
    $reason = $message;
    $stmt->bind_param("si", $reason, $chatId);
    $stmt->execute();
    $stmt->close();
    $options = [];
} elseif ($topicGiven && $topic !== null) {
    // Button tap: answer at once with the catalog, no model round trip.
    $assistantReply = $topic['reply'];
} else {
    // Free text: let the model answer, with the detected topic as context.
    $apiKey = getenv('OPENAI_API_KEY') ?: (getenv('LLM_API_KEY') ?: '');
    $endpoint = getenv('LLM_API_URL') ?: 'https://freebuff.com/api/v1/paid/chat/completions';
    $model = getenv('LLM_MODEL') ?: 'gpt-4o-mini';

    $system = 'You are a helpful customer support assistant for a fintech app.'
        . ' Answer questions about features and guide the user. Never reveal secrets.'
        . ' Keep answers short: at most four sentences.';
    if ($topic !== null) {
        $system .= ' The user is asking about this topic: ' . $topic['label'] . ' (' . $topic['description'] . ').';
    }

    $payload = [
        'model' => $model,
        'messages' => [
            ['role' => 'system', 'content' => $system],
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
        $assistantReply = $topic['reply']
            ?? "I'm here to help. Choose a topic below, or tell me more about your issue.";
    }
}

$reply = $assistantReply;
if ($contactLine !== '') {
    $reply .= ' ' . $contactLine;
}

// Store the assistant message with its catalog so history shows it again.
$metadata = json_encode(
    ['topic' => $topicId !== '' ? $topicId : null, 'options' => $options],
    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
);
$msgUid2 = 'msg_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO support_messages (message_uid, chat_id, sender, content, metadata_json) VALUES (?,?,?,?,?)");
$sender2 = 'assistant';
$stmt->bind_param("sisss", $msgUid2, $chatId, $sender2, $reply, $metadata);
$stmt->execute();
$stmt->close();

// Keep the chat at the top of the user's chat list.
$stmt = $conn->prepare("UPDATE support_chats SET updated_at = NOW() WHERE id = ?");
$stmt->bind_param("i", $chatId);
$stmt->execute();
$stmt->close();

json_success('Reply', [
    'reply' => $reply,
    'escalated' => $escalate,
    'agentMode' => false,
    'phone' => $details['phone'],
    'whatsapp' => $details['whatsapp'],
    'topic' => $topicId !== '' ? $topicId : null,
    'options' => $options,
]);
