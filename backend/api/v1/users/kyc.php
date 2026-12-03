<?php
/**
 * POST /api/v1/users/kyc.php
 * Submit KYC verification: requires an ID document upload (base64 data URL or URL).
 * Sets kyc_status='verified' and selected tier (Basic/Standard/Premium).
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../config/app.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();

$allowedTiers = ['Basic', 'Standard', 'Premium'];
$tier = sanitize_string($input['tier'] ?? 'Standard');
if (!in_array($tier, $allowedTiers, true)) {
    json_error('Invalid KYC tier. Choose Basic, Standard or Premium.', 400);
}

$doc = trim($input['idDocument'] ?? ($input['id_document'] ?? ''));

// Fetch existing document (if any) for users updating their tier.
$existingDoc = null;
$existingStatus = $user['kyc_status'] ?? 'unverified';
$conn = get_db_connection();
$stmtEx = $conn->prepare("SELECT kyc_document_url, kyc_status FROM users WHERE id = ? LIMIT 1");
$stmtEx->bind_param("i", $user['id']);
$stmtEx->execute();
$exRow = $stmtEx->get_result()->fetch_assoc();
$stmtEx->close();
$existingDoc = $exRow['kyc_document_url'] ?? null;
$existingStatus = $exRow['kyc_status'] ?? $existingStatus;

if ($doc === '' && ($existingStatus !== 'verified' || empty($existingDoc))) {
    json_error('ID document upload is required for KYC verification', 400, ['needsDocument' => true]);
}

// Save base64 data URL to disk if provided; otherwise accept a URL as-is.
$docUrl = null;
if ($doc === '') {
    $docUrl = $existingDoc;
} else if (preg_match('#^data:image/(png|jpe?g|webp);base64,#i', $doc)) {
    $parts = explode(',', $doc, 2);
    $meta = $parts[0];
    $data = base64_decode($parts[1] ?? '', true);
    if ($data === false) {
        json_error('Invalid ID document encoding', 400);
    }
    preg_match('#^data:image/([a-zA-Z0-9+]+);base64,#', $meta, $m);
    $ext = strtolower($m[1] ?? 'png');
    if ($ext === 'jpeg') $ext = 'jpg';
    $fileName = 'kyc_' . $user['id'] . '_' . time() . '.' . $ext;

    $cloudName = getenv('CLOUDINARY_CLOUD_NAME') ?: 'dguvkirdr';
    $uploadPreset = getenv('CLOUDINARY_UPLOAD_PRESET') ?: 'futyApp';
    $uploadedUrl = null;
    if ($cloudName && $uploadPreset && function_exists('curl_init')) {
        $mime = 'image/' . ($ext === 'jpg' ? 'jpeg' : $ext);
        $tmpFile = tempnam(sys_get_temp_dir(), 'kyc_');
        @file_put_contents($tmpFile, $data);
        $cfile = new CURLFile($tmpFile, $mime, $fileName);
        $post = ['file' => $cfile, 'upload_preset' => $uploadPreset];
        $ch = curl_init("https://api.cloudinary.com/v1_1/{$cloudName}/image/upload");
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $post);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_TIMEOUT, 30);
        $resp = curl_exec($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        @unlink($tmpFile);
        if ($httpCode >= 200 && $httpCode < 300 && $resp) {
            $json = json_decode($resp, true);
            if (is_array($json) && !empty($json['secure_url'])) {
                $uploadedUrl = $json['secure_url'];
            }
        }
    }

    if ($uploadedUrl) {
        $docUrl = $uploadedUrl;
    } else {
        // Fallback to local storage if Cloudinary is unavailable.
        $uploadDir = __DIR__ . '/../../../uploads/kyc/';
        if (!is_dir($uploadDir)) {
            @mkdir($uploadDir, 0755, true);
        }
        if (@file_put_contents($uploadDir . $fileName, $data) === false) {
            json_error('Failed to store ID document', 500);
        }
        $appConfig = require __DIR__ . '/../../../config/app.php';
        $docUrl = rtrim($appConfig['app_url'] ?? '', '/') . '/uploads/kyc/' . $fileName;
    }
} else {
    $docUrl = filter_var($doc, FILTER_SANITIZE_URL);
}

$fullName = sanitize_string($input['fullName'] ?? ($user['name'] ?? ''));
$phone = sanitize_string($input['phone'] ?? ($user['phone'] ?? ''));

$conn = get_db_connection();

$stmt = $conn->prepare("UPDATE users SET kyc_status = 'verified', tier = ?, kyc_document_url = ?, name = COALESCE(NULLIF(?, ''), name), phone = COALESCE(NULLIF(?, ''), phone) WHERE id = ?");
$stmt->bind_param("ssssi", $tier, $docUrl, $fullName, $phone, $user['id']);
$stmt->execute();
$stmt->close();

$stmt = $conn->prepare("SELECT user_uid, name, email, phone, avatar_url, revtag, kyc_status, tier, kyc_document_url, is_demo FROM users WHERE id = ? LIMIT 1");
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
        'kycDocumentUrl' => $refreshed['kyc_document_url'],
        'isDemo' => (bool) $refreshed['is_demo'],
    ],
]);
