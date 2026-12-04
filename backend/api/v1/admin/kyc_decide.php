<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_admin_user();
$conn = get_db_connection();
$input = get_json_input();

$userId = (int) ($input['userId'] ?? 0);
$status = trim((string) ($input['status'] ?? ''));
$tier = trim((string) ($input['tier'] ?? 'Standard'));

if ($userId <= 0) {
    json_error('userId is required', 400);
}
if (!in_array($status, ['verified', 'rejected', 'pending', 'unverified'], true)) {
    json_error('Invalid status', 400);
}
if (!in_array($tier, ['Basic', 'Standard', 'Premium'], true)) {
    $tier = 'Standard';
}

$stmt = $conn->prepare("UPDATE users SET kyc_status = ?, tier = ? WHERE id = ?");
$stmt->bind_param('ssi', $status, $tier, $userId);
$stmt->execute();
$affected = $stmt->affected_rows;
$stmt->close();

if ($affected < 0) {
    json_error('Failed to update KYC status', 500);
}

$stmt = $conn->prepare("SELECT id, user_uid, name, email, revtag, kyc_status, tier, kyc_document_type, kyc_document_front_url, kyc_document_back_url, kyc_selfie_url, kyc_document_url FROM users WHERE id = ? LIMIT 1");
$stmt->bind_param('i', $userId);
$stmt->execute();
$res = $stmt->get_result();
$refreshed = $res->fetch_assoc();
$stmt->close();

json_success('KYC status updated', ['user' => $refreshed]);
