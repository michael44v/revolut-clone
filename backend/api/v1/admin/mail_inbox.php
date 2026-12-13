<?php
/**
 * Inbox for the admin mailbox (support@volut.online), read over IMAP.
 *
 *   GET  /api/v1/admin/mail/inbox
 *          Recent messages, newest first: uid, from, subject, date, unseen.
 *   GET  /api/v1/admin/mail/inbox/message?uid=<n>
 *          Full message text, and marks the message as read.
 *
 * The mailbox settings come from app_imap_config() in includes/mailer.php
 * (backend/.env, IMAP_* keys; they default to the SMTP mailbox).
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/mailer.php';

require_admin_user();

$config = app_imap_config();
if (!$config['imap_available']) {
    json_error('The inbox cannot be read: the PHP imap extension is not installed on this server. Ask the host to enable php-imap.', 500);
}
if ($config['host'] === '' || $config['user'] === '' || !$config['has_pass']) {
    json_error('The inbox is not set up: set IMAP_PASS (or SMTP_PASS) in backend/.env on the server.', 500);
}

[$stream, $error] = app_imap_open($config);
if ($stream === null) {
    json_error($error ?? 'Could not open the mailbox.', 500);
}

$wantsMessage = ($_GET['action'] ?? '') === 'message' || isset($_GET['uid']);
if ($wantsMessage) {
    $uid = (int) ($_GET['uid'] ?? 0);
    if ($uid <= 0) {
        imap_close($stream);
        json_error('A message uid is required', 400);
    }
    $message = app_imap_fetch_message($stream, $uid);
    imap_close($stream);
    if ($message === null) {
        json_error('Message not found', 404);
    }
    // Mark as read after the read-only copy, so the panel and the mailbox agree.
    $message['unseen'] = false;
    if ($config['imap_available']) {
        app_imap_mark_seen($config, $uid);
    }
    json_success('Message', [
        'mailbox' => $config['user'],
        'status' => app_imap_status($config),
        'message' => $message,
    ]);
}

$check = @imap_check($stream);
$total = $check === false ? 0 : (int) ($check->Nmsgs ?? 0);
$limit = max(1, min(50, (int) ($_GET['limit'] ?? 30)));

$messages = [];
if ($total > 0) {
    $to = $total;
    $from = max(1, $total - $limit + 1);
    $sequence = $from === $to ? (string) $to : $from . ':' . $to;
    $headers = @imap_fetch_overview($stream, $sequence, 0);
    if (is_array($headers)) {
        foreach (array_reverse($headers) as $header) {
            $uid = (int) ($header->uid ?? 0);
            if ($uid <= 0) {
                continue;
            }
            $fromName = '';
            $fromEmail = '';
            if (isset($header->from[0])) {
                $f = $header->from[0];
                $mailbox = (string) ($f->mailbox ?? '');
                $host = (string) ($f->host ?? '');
                $fromEmail = $mailbox !== '' && $host !== '' ? $mailbox . '@' . $host : $mailbox;
                $fromName = app_mail_decode_header((string) ($f->personal ?? ''));
            }
            $subject = app_mail_decode_header((string) ($header->subject ?? ''));
            $date = '';
            if (!empty($header->date)) {
                $ts = @strtotime((string) $header->date);
                $date = $ts === false ? (string) $header->date : gmdate('c', $ts);
            }
            $messages[] = [
                'uid' => $uid,
                'from' => $fromEmail,
                'fromName' => $fromName,
                'subject' => $subject !== '' ? $subject : '(no subject)',
                'date' => $date,
                'unseen' => isset($header->seen) ? !$header->seen : !str_contains((string) ($header->flags ?? ''), '\\Seen'),
            ];
        }
    }
}
@imap_close($stream);

json_success('Inbox', [
    'mailbox' => $config['user'],
    'total' => $total,
    'unseen' => count(array_filter($messages, function ($m) { return $m['unseen']; })),
    'messages' => $messages,
]);
