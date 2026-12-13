<?php
/**
 * POST /api/v1/admin/mail/send  (multipart/form-data or JSON)
 *
 * Fields:
 *   email       recipient address (or userId, resolved from the users table)
 *   subject     message subject
 *   body        plain text message
 *   attachment  optional image file (jpeg, png, gif or webp, max 5 MB)
 *   inReplyTo   Message-ID of the mail being answered (threading)
 *   references  Message-ID chain; defaults to inReplyTo
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/mailer.php';

$admin = require_admin_user();

$input = !empty($_POST) ? $_POST : get_json_input();

$email = sanitize_email((string) ($input['email'] ?? ''));
$userId = (int) ($input['userId'] ?? $input['user_id'] ?? 0);
$subject = trim(str_replace(["\r", "\n"], ' ', (string) ($input['subject'] ?? '')));
$body = trim((string) ($input['body'] ?? ''));
$inReplyTo = trim((string) ($input['inReplyTo'] ?? $input['in_reply_to'] ?? ''));
$references = trim((string) ($input['references'] ?? ''));
if ($references === '' && $inReplyTo !== '') {
    $references = $inReplyTo;
}

if ($email === '' && $userId > 0) {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT email FROM users WHERE id = ? LIMIT 1");
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    $email = sanitize_email((string) ($row['email'] ?? ''));
}

if ($email === '' || !validate_email($email)) {
    json_error('A valid recipient email is required', 400);
}
if ($subject === '') {
    json_error('A subject is required', 400);
}
if (mb_strlen($subject) > 200) {
    json_error('The subject must be 200 characters or less', 400);
}
if ($body === '') {
    json_error('A message body is required', 400);
}
if (mb_strlen($body) > 20000) {
    json_error('The message body must be 20000 characters or less', 400);
}

// Look up the display name when the address belongs to a user.
$conn = get_db_connection();
$stmt = $conn->prepare("SELECT name FROM users WHERE email = ? LIMIT 1");
$stmt->bind_param('s', $email);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();
$toName = trim((string) ($row['name'] ?? ''));

$attachment = null;
$attachmentName = '';
if (!empty($_FILES['attachment']) && is_array($_FILES['attachment'])) {
    $file = $_FILES['attachment'];

    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_INI_SIZE
        || ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_FORM_SIZE) {
        json_error('The image is larger than the server upload limit', 400);
    }
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_error('The image could not be uploaded (error code ' . (int) ($file['error'] ?? -1) . ')', 400);
    }
    if ((int) $file['size'] > 5 * 1024 * 1024) {
        json_error('The image must be 5 MB or smaller', 400);
    }

    $allowed = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/gif' => 'gif',
        'image/webp' => 'webp',
    ];
    $mime = 'unknown';
    if (class_exists('finfo')) {
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = (string) $finfo->file((string) $file['tmp_name']);
    } elseif (function_exists('mime_content_type')) {
        $mime = (string) mime_content_type((string) $file['tmp_name']);
    }
    if (!isset($allowed[$mime])) {
        json_error('Attach a JPEG, PNG, GIF or WebP image', 400);
    }

    $baseName = pathinfo((string) ($file['name'] ?? 'image'), PATHINFO_FILENAME);
    $baseName = preg_replace('/[^A-Za-z0-9._-]+/', '-', (string) $baseName) ?: 'image';
    $attachmentName = $baseName . '.' . $allowed[$mime];
    $attachment = ['path' => (string) $file['tmp_name'], 'name' => $attachmentName];
}

try {
    $result = send_app_mail($email, $toName, $subject, $body, $attachment, $inReplyTo !== '' ? $inReplyTo : null, $references !== '' ? $references : null);
} catch (Throwable $e) {
    log_mail_attempt([
        'admin_id' => (int) $admin['id'],
        'to' => $email,
        'subject' => $subject,
        'attachment' => $attachmentName,
        'success' => false,
        'transport' => app_mail_config()['transport'],
        'in_reply_to' => $inReplyTo,
        'error' => $e->getMessage(),
    ]);
    json_error('The mail was not sent: ' . $e->getMessage(), 502);
}

log_mail_attempt([
    'admin_id' => (int) $admin['id'],
    'to' => $email,
    'subject' => $subject,
    'attachment' => $attachmentName,
    'success' => true,
    'transport' => $result['transport'],
    'in_reply_to' => $inReplyTo,
    'message_id' => $result['message_id'],
]);

json_success('Mail sent', [
    'to' => $email,
    'to_name' => $toName,
    'subject' => $subject,
    'attachment' => $attachmentName,
    'transport' => $result['transport'],
    'message_id' => $result['message_id'],
]);
