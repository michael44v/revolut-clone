<?php
/**
 * POST /api/v1/users/kyc
 *
 * Multi-step KYC submission:
 *   { tier, documentType, documentFront, documentBack, selfie }
 *
 * Every image may be a base64 data URL or an https URL. Images are stored on
 * Cloudinary when configured, with a local uploads/kyc fallback.
 *
 * Submissions are stored with kyc_status='pending' and an admin approves or
 * rejects them from the admin panel. Already-verified users updating their
 * tier keep their verified status.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../config/app.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

/**
 * Persist one KYC image (base64 data URL or URL) and return its public URL.
 */
function store_kyc_image(int $userId, string $image, string $label): string
{
    if (!preg_match('#^data:image/(png|jpe?g|webp);base64,#i', $image)) {
        $url = filter_var($image, FILTER_SANITIZE_URL);
        if (!is_string($url) || $url === '') {
            json_error("Invalid {$label} image", 400);
        }
        return $url;
    }

    $parts = explode(',', $image, 2);
    $meta = $parts[0] ?? '';
    $data = base64_decode($parts[1] ?? '', true);
    if ($data === false) {
        json_error("Invalid {$label} image encoding", 400);
    }

    preg_match('#^data:image/([a-zA-Z0-9+]+);base64,#', $meta, $m);
    $ext = strtolower($m[1] ?? 'png');
    if ($ext === 'jpeg') {
        $ext = 'jpg';
    }
    $fileName = 'kyc_' . $userId . '_' . $label . '_' . time() . '.' . $ext;

    $cloudName = getenv('CLOUDINARY_CLOUD_NAME') ?: 'dguvkirdr';
    $uploadPreset = getenv('CLOUDINARY_UPLOAD_PRESET') ?: 'futyApp';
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
                return $json['secure_url'];
            }
        }
    }

    // Fallback to local storage if Cloudinary is unavailable.
    $uploadDir = __DIR__ . '/../../../uploads/kyc/';
    if (!is_dir($uploadDir)) {
        @mkdir($uploadDir, 0755, true);
    }
    if (@file_put_contents($uploadDir . $fileName, $data) === false) {
        json_error("Failed to store {$label} image", 500);
    }
    $appConfig = require __DIR__ . '/../../../config/app.php';
    return rtrim($appConfig['app_url'] ?? '', '/') . '/uploads/kyc/' . $fileName;
}

$user = require_authenticated_user();
$input = get_json_input();

$allowedTiers = ['Basic', 'Standard', 'Premium'];
$tier = sanitize_string($input['tier'] ?? 'Standard');
if (!in_array($tier, $allowedTiers, true)) {
    json_error('Invalid KYC tier. Choose Basic, Standard or Premium.', 400);
}

$allowedDocTypes = ['passport', 'national_id', 'drivers_license'];
$documentType = strtolower(sanitize_string($input['documentType'] ?? ($input['document_type'] ?? '')));
if (!in_array($documentType, $allowedDocTypes, true)) {
    json_error('Select a valid document type', 400, ['needsDocumentType' => true]);
}

$front = trim($input['documentFront'] ?? ($input['front'] ?? ($input['idDocument'] ?? '')));
$back = trim($input['documentBack'] ?? ($input['back'] ?? ''));
$selfie = trim($input['selfie'] ?? ($input['selfieImage'] ?? ''));

if ($front === '') {
    json_error('Upload the front of your document', 400, ['needsDocumentFront' => true]);
}
if ($back === '') {
    json_error('Upload the back of your document', 400, ['needsDocumentBack' => true]);
}
if ($selfie === '') {
    json_error('Upload a selfie to complete verification', 400, ['needsSelfie' => true]);
}

$conn = get_db_connection();

$stmtEx = $conn->prepare("SELECT kyc_status FROM users WHERE id = ? LIMIT 1");
$stmtEx->bind_param("i", $user['id']);
$stmtEx->execute();
$exRow = $stmtEx->get_result()->fetch_assoc();
$stmtEx->close();
$existingStatus = $exRow['kyc_status'] ?? ($user['kyc_status'] ?? 'unverified');

$frontUrl = store_kyc_image((int) $user['id'], $front, 'front');
$backUrl = store_kyc_image((int) $user['id'], $back, 'back');
$selfieUrl = store_kyc_image((int) $user['id'], $selfie, 'selfie');

// Verified users changing tier stay verified; new submissions await review.
$status = $existingStatus === 'verified' ? 'verified' : 'pending';
$message = $status === 'verified'
    ? 'KYC details updated'
    : 'KYC documents submitted for verification';

$fullName = sanitize_string($input['fullName'] ?? ($user['name'] ?? ''));
$phone = sanitize_string($input['phone'] ?? ($user['phone'] ?? ''));

$stmt = $conn->prepare("UPDATE users SET kyc_status = ?, tier = ?, kyc_document_type = ?, kyc_document_front_url = ?, kyc_document_back_url = ?, kyc_selfie_url = ?, kyc_document_url = ?, name = COALESCE(NULLIF(?, ''), name), phone = COALESCE(NULLIF(?, ''), phone) WHERE id = ?");
$stmt->bind_param("sssssssssi", $status, $tier, $documentType, $frontUrl, $backUrl, $selfieUrl, $frontUrl, $fullName, $phone, $user['id']);
$stmt->execute();
$stmt->close();

$stmt = $conn->prepare("SELECT user_uid, name, email, phone, avatar_url, revtag, kyc_status, tier, kyc_document_type, kyc_document_front_url, kyc_document_back_url, kyc_selfie_url, kyc_document_url, is_demo FROM users WHERE id = ? LIMIT 1");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$refreshed = $stmt->get_result()->fetch_assoc();
$stmt->close();

json_success($message, [
    'profile' => [
        'id' => $refreshed['user_uid'],
        'name' => $refreshed['name'],
        'email' => $refreshed['email'],
        'phone' => $refreshed['phone'],
        'avatar' => $refreshed['avatar_url'],
        'tag' => $refreshed['revtag'],
        'tier' => $refreshed['tier'],
        'kycStatus' => $refreshed['kyc_status'],
        'kycDocumentType' => $refreshed['kyc_document_type'],
        'kycDocumentFrontUrl' => $refreshed['kyc_document_front_url'],
        'kycDocumentBackUrl' => $refreshed['kyc_document_back_url'],
        'kycSelfieUrl' => $refreshed['kyc_selfie_url'],
        'kycDocumentUrl' => $refreshed['kyc_document_url'],
        'isDemo' => (bool) $refreshed['is_demo'],
    ],
]);
