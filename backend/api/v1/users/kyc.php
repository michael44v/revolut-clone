<?php
/**
 * POST /api/v1/users/kyc.php
 * Submit KYC verification and select one of the three tiers.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();

$allowedTiers = ['Basic', 'Standard', 'Premium'];
$tier = sanitize_string($input['tier'] ?? 'Basic');
if (!in_array($tier, $allowedTiers, true)) {
    json_error('Invalid KYC tier. Choose Basic, Standard or Premium.', 400);
}

// Optional personal details (stored as best-effort; schema only persists tier/kyc_status).
$fullName = sanitize_string($input['fullName'] ?? ($user['name'] ?? ''));
$phone = sanitize_string($input['phone'] ?? ($user['phone'] ?? ''));

$conn = get_db_connection();

$stmt = $conn->prepare("UPDATE users SET kyc_status = 'verified', tier = ?, name = COALESCE(NULLIF(?, ''), name), phone = COALESCE(NULLIF(?, ''), phone) WHERE id = ?");
$stmt->bind_param("sssi", $tier, $fullName, $phone, $user['id']);
$stmt->execute();
$stmt->close();

// Refresh user record
$stmt = $conn->prepare("SELECT user_uid, name, email, phone, avatar_url, revtag, kyc_status, tier, is_demo FROM users WHERE id = ? LIMIT 1");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$refreshed = $stmt->get_result()->fetch_assoc();
$stmt->close();

json_success('KYC verification completed', [
    'profile' => [
        'id' => $refreshed['user_uid'],
        'name' => $refreshed['name'],
        'email' => $refreshed['email'],
        'phone' => $refreshed['phone'],
        'avatar' => $refreshed['avatar_url'],
        'tag' => $refreshed['revtag'],
        'tier' => $refreshed['tier'],
        'kycStatus' => $refreshed['kyc_status'],
        'isDemo' => (bool) $refreshed['is_demo'],
    ],
]);
