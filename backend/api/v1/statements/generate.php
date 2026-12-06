<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));
$from = sanitize_string($input['from'] ?? '');
$to = sanitize_string($input['to'] ?? '');
$format = strtolower(sanitize_string($input['format'] ?? 'pdf'));
if (!in_array($format, ['pdf','csv'], true)) $format = 'pdf';

$uid = 'stmt_' . bin2hex(random_bytes(8));
$url = "https://volut.online/revolut_api/backend/statements/{$uid}.{$format}";
$stmt = $conn->prepare("INSERT INTO statements (statement_uid, user_id, currency, period_start, period_end, format, file_url, status) VALUES (?,?,?,?,?,?,?,?)");
$status = 'ready';
$stmt->bind_param("sissssss", $uid, $user['id'], $currency, $from, $to, $format, $url, $status);
$stmt->execute();
$stmt->close();

json_success('Statement generated', ['statementUid' => $uid, 'fileUrl' => $url, 'format' => $format]);
