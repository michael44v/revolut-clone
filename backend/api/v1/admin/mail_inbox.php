<?php
/**
 * Inbox for the admin mailbox (support@volut.online).
 *
 *   GET  /api/v1/admin/mail/inbox
 *          Recent messages, newest first: uid, from, subject, date, unseen.
 *   GET  /api/v1/admin/mail/inbox/message?uid=<n>
 *          Full message text, and marks the message as read.
 *
 * The mailbox is read with includes/imap_client.php, which speaks IMAP over a
 * normal socket, so the host needs no PHP imap extension.
 * Settings: app_imap_config() in includes/mailer.php (backend/.env IMAP_*).
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/mailer.php';

require_admin_user();

$config = app_imap_config();
if ($config['host'] === '' || $config['user'] === '' || !$config['has_pass']) {
    json_error('The inbox is not set up: set IMAP_PASS (or SMTP_PASS) in backend/.env on the server.', 500);
}

if (isset($_GET['uid'])) {
    $uid = (int) $_GET['uid'];
    if ($uid <= 0) {
        json_error('A message uid is required', 400);
    }
    [$message, $error] = app_imap_message($config, $uid);
    if ($message === null) {
        json_error($error ?? 'Message not found', 404);
    }
    json_success('Message', [
        'mailbox' => $config['user'],
        'message' => $message,
    ]);
}

$limit = (int) ($_GET['limit'] ?? 30);
[$inbox, $error] = app_imap_list($config, $limit);
if ($inbox === null) {
    json_error($error ?? 'The inbox could not be read.', 500);
}

json_success('Inbox', [
    'mailbox' => $config['user'],
    'total' => $inbox['total'],
    'unseen' => $inbox['unseen'],
    'messages' => $inbox['messages'],
]);
