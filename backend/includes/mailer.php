<?php
/**
 * Outgoing mail helper built on PHPMailer.
 *
 * PHPMailer is vendored in backend/vendor/PHPMailer because the shared host has
 * no Composer. Settings come from backend/.env:
 *
 *   MAIL_TRANSPORT=smtp|mail   (default: smtp when SMTP_PASS is set, else mail)
 *   SMTP_HOST=mail.volut.online
 *   SMTP_PORT=587
 *   SMTP_SECURE=tls|ssl|none   (tls = STARTTLS on port 587)
 *   SMTP_USER=support@volut.online
 *   SMTP_PASS=
 *   MAIL_FROM=support@volut.online
 *   MAIL_FROM_NAME=Revolut
 *   MAIL_CTA_LABEL=Login            (button in the mail; empty hides it)
 *   MAIL_CTA_URL=                   (button link; default app login page)
 *   IMAP_HOST=                      (defaults to SMTP_HOST; read the admin mailbox)
 *   IMAP_PORT=993
 *   IMAP_SECURE=ssl|tls|none
 *   IMAP_USER=                      (defaults to SMTP_USER)
 *   IMAP_PASS=                      (defaults to SMTP_PASS)
 *   IMAP_MAILBOX=INBOX
 *
 * With no SMTP_PASS the host's local mail program (Exim) is used instead, so
 * sending works before a mailbox password is added to the server .env.
 */

require_once __DIR__ . '/../config/app.php';
require_once __DIR__ . '/../vendor/PHPMailer/src/Exception.php';
require_once __DIR__ . '/../vendor/PHPMailer/src/SMTP.php';
require_once __DIR__ . '/../vendor/PHPMailer/src/PHPMailer.php';
require_once __DIR__ . '/imap_client.php';

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\SMTP;

function app_mail_config(): array
{
    $pass = (string) get_env_var('SMTP_PASS', '');
    $transport = strtolower(trim((string) get_env_var('MAIL_TRANSPORT', '')));
    if ($transport !== 'smtp' && $transport !== 'mail') {
        $transport = $pass !== '' ? 'smtp' : 'mail';
    }

    $secure = strtolower(trim((string) get_env_var('SMTP_SECURE', 'tls')));
    if ($secure !== 'ssl' && $secure !== 'none') {
        $secure = 'tls';
    }

    $fromEmail = (string) get_env_var('MAIL_FROM', 'support@volut.online');

    $ctaUrl = trim((string) get_env_var('MAIL_CTA_URL', ''));
    if ($ctaUrl === '') {
        $ctaUrl = 'https://volut.online/revolut_api/backend/app/login.html';
    }

    return [
        'transport' => $transport,
        'host' => (string) get_env_var('SMTP_HOST', 'mail.volut.online'),
        'port' => (int) get_env_var('SMTP_PORT', 587),
        'secure' => $secure,
        'user' => (string) get_env_var('SMTP_USER', $fromEmail),
        'pass' => $pass,
        'pass_set' => $pass !== '',
        'from_email' => $fromEmail,
        'from_name' => (string) get_env_var('MAIL_FROM_NAME', 'Revolut'),
        'cta_label' => trim((string) get_env_var('MAIL_CTA_LABEL', 'Login')),
        'cta_url' => $ctaUrl,
        'timeout' => (int) get_env_var('SMTP_TIMEOUT', 20),
    ];
}

/**
 * Builds the Revolut-style mail body: wordmark, the subject as a big heading,
 * the message text, a purple button and, when given, the image inside the mail.
 *
 * Layout uses tables and inline styles because mail clients ignore CSS files.
 */
function app_mail_html(string $text, string $subject = '', bool $hasImage = false): string
{
    $font = "font-family:-apple-system,'Segoe UI',Arial,Helvetica,sans-serif;";
    $heading = nl2br(htmlspecialchars(trim($subject), ENT_QUOTES, 'UTF-8'), false);
    $safe = nl2br(htmlspecialchars(trim($text), ENT_QUOTES, 'UTF-8'), false);
    $config = app_mail_config();

    $html = '<!doctype html><html><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width,initial-scale=1"></head>'
        . '<body style="margin:0;padding:0;background:#f2f3f5;' . $font . '">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f3f5;">'
        . '<tr><td align="center" style="padding:24px 12px;">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden;">';

    // Wordmark only. No logo picture inside the mail body.
    // The sender profile picture in Gmail is controlled by BIMI, not by this mail.
    $html .= '<tr><td align="center" style="padding:36px 28px 0;' . $font . '">'
        . '<div style="font-size:24px;font-weight:700;letter-spacing:-0.6px;color:#0b0d14;">Revolut</div>'
        . '</td></tr>';

    // Heading from the subject.
    if ($heading !== '') {
        $html .= '<tr><td align="center" style="padding:34px 28px 0;' . $font . '">'
            . '<h1 style="margin:0;font-size:32px;line-height:1.2;font-weight:700;color:#0b0d14;">' . $heading . '</h1>'
            . '</td></tr>';
    }

    // Message text.
    $html .= '<tr><td align="center" style="padding:22px 28px 0;' . $font . 'font-size:17px;line-height:1.6;color:#111827;">'
        . $safe
        . '</td></tr>';

    // Button.
    if ($config['cta_label'] !== '') {
        $label = htmlspecialchars($config['cta_label'], ENT_QUOTES, 'UTF-8');
        $url = htmlspecialchars($config['cta_url'], ENT_QUOTES, 'UTF-8');
        $html .= '<tr><td align="center" style="padding:30px 28px 0;' . $font . '">'
            . '<a href="' . $url . '" style="display:inline-block;background:#4b3cf5;color:#ffffff;'
            . 'font-size:17px;font-weight:500;text-decoration:none;padding:16px 34px;border-radius:999px;">'
            . $label . '</a>'
            . '</td></tr>';
    }

    // Image inside the mail.
    if ($hasImage) {
        $html .= '<tr><td style="padding:30px 0 0;">'
            . '<img src="cid:mailimage" alt="" width="480" style="display:block;width:100%;max-width:480px;height:auto;border:0;">'
            . '</td></tr>';
    }

    // Footer.
    $from = htmlspecialchars($config['from_name'], ENT_QUOTES, 'UTF-8');
    $html .= '<tr><td align="center" style="padding:28px 28px 32px;' . $font
        . 'font-size:12px;line-height:1.6;color:#8a8f98;">'
        . 'This message was sent by ' . $from . '. If you were not expecting it, you can ignore this email.'
        . '</td></tr>'
        . '</table></td></tr></table></body></html>';

    return $html;
}

/**
 * Send one message.
 *
 * @param array|null $attachment ['path' => string, 'name' => string]
 * @param string|null $inReplyTo Message-ID of the mail being replied to
 * @param string|null $references Message-ID chain for threading
 * @return array{transport:string, message_id:string}
 */
function send_app_mail(
    string $toEmail,
    string $toName,
    string $subject,
    string $bodyText,
    ?array $attachment = null,
    ?string $inReplyTo = null,
    ?string $references = null
): array {
    $config = app_mail_config();

    $mail = new PHPMailer(true);
    $mail->CharSet = 'UTF-8';
    // Use the mail domain in Message-ID and EHLO. The host machine name
    // (e.g. da46.host-ww.net) fails Gmail alignment checks even with SPF/DKIM.
    $mailDomain = preg_replace('/^.*@/', '', (string) $config['from_email']);
    $mail->Hostname = $mailDomain !== '' ? $mailDomain : 'volut.online';
    $mail->isHTML(true);
    $mail->Subject = $subject;
    $mail->Body = app_mail_html($bodyText, $subject, $attachment !== null);
    $mail->AltBody = $bodyText;
    $mail->setFrom($config['from_email'], $config['from_name']);
    $mail->addReplyTo($config['from_email'], $config['from_name']);
    $mail->addAddress($toEmail, $toName);
    $mail->addCustomHeader('List-Unsubscribe', '<mailto:' . $config['from_email'] . '>');
    // Threading headers, so the reply lands in the sender's mail thread.
    foreach (['In-Reply-To' => $inReplyTo, 'References' => $references] as $header => $value) {
        $value = trim((string) $value);
        if ($value !== '') {
            if (!str_starts_with($value, '<')) {
                $value = '<' . trim($value, '<>') . '>';
            }
            $mail->addCustomHeader($header, $value);
        }
    }

    if ($config['transport'] === 'smtp') {
        if ($config['pass'] === '') {
            throw new RuntimeException('SMTP_PASS is empty in backend/.env, so SMTP login cannot work.');
        }
        $mail->isSMTP();
        $mail->Host = $config['host'];
        $mail->Port = $config['port'];
        $mail->SMTPAuth = true;
        $mail->Username = $config['user'];
        $mail->Password = $config['pass'];
        $mail->Timeout = $config['timeout'];
        $mail->SMTPAutoTLS = $config['secure'] === 'tls';
        if ($config['secure'] === 'ssl') {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
        } elseif ($config['secure'] === 'tls') {
            $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        }
    } else {
        // Host mail program (Exim). No login needed; the From address is local.
        $mail->isMail();
    }

    if ($attachment !== null) {
        if (!is_readable((string) $attachment['path'])) {
            throw new RuntimeException('The attached file could not be read.');
        }
        // Inline image, shown in the mail body (cid:mailimage).
        $mail->addEmbeddedImage(
            (string) $attachment['path'],
            'mailimage',
            (string) $attachment['name']
        );
    }

    try {
        $mail->send();
    } catch (Throwable $e) {
        throw new RuntimeException(app_mail_failure_message($e));
    }

    return [
        'transport' => $config['transport'],
        'message_id' => (string) $mail->getLastMessageID(),
    ];
}

/**
 * Turns a PHPMailer error into a short, clear sentence for the admin panel.
 * The server's own words stay at the end, so the cause is not hidden.
 */
function app_mail_failure_message(Throwable $e): string
{
    $raw = trim($e->getMessage());
    $lower = strtolower($raw);
    $config = app_mail_config();
    $where = $config['host'] . ':' . $config['port'] . ' (' . $config['secure'] . ')';

    if (str_contains($lower, 'authenticate') || str_contains($lower, '535')
        || str_contains($lower, '5.7.8') || str_contains($lower, 'invalid credentials')) {
        return 'The mail server refused the login for ' . $config['user']
            . '. Check SMTP_USER and SMTP_PASS in backend/.env on the server.'
            . ' Server said: ' . $raw;
    }
    if (str_contains($lower, 'connect_host') || str_contains($lower, 'connection refused')
        || str_contains($lower, 'could not connect') || str_contains($lower, 'timed out')
        || str_contains($lower, 'connection timed out') || str_contains($lower, 'getaddrinfo')) {
        return 'The mailer cannot connect to ' . $where
            . '. Check SMTP_HOST, SMTP_PORT and SMTP_SECURE in backend/.env on the server.'
            . ' Server said: ' . $raw;
    }
    if (str_contains($lower, 'starttls') || str_contains($lower, 'certificate')
        || str_contains($lower, 'ssl') || str_contains($lower, 'tls')) {
        return 'The secure connection to ' . $where . ' failed.'
            . ' Check SMTP_PORT and SMTP_SECURE in backend/.env (587 with tls, or 465 with ssl).'
            . ' Server said: ' . $raw;
    }
    if (str_contains($lower, 'recipient') || str_contains($lower, 'data not accepted')
        || str_contains($lower, '550') || str_contains($lower, 'sender')) {
        return 'The mail server rejected the message. Check the sender address MAIL_FROM and the recipient.'
            . ' Server said: ' . $raw;
    }

    return 'The mail could not be sent.' . ($raw !== '' ? ' Server said: ' . $raw : '');
}

/**
 * Opens a real SMTP session and tries the login, without sending a message.
 * Used by GET /admin/mail/status so the admin panel can show the exact cause.
 *
 * @return array{ok:bool, transport:string, host:string, port:int, secure:string, user:string, password_set:bool, detail:string}
 */
function app_mail_smtp_check(): array
{
    $config = app_mail_config();
    $result = [
        'ok' => false,
        'transport' => $config['transport'],
        'host' => $config['host'],
        'port' => $config['port'],
        'secure' => $config['secure'],
        'user' => $config['user'],
        'password_set' => $config['pass_set'],
        'detail' => '',
    ];

    if ($config['transport'] !== 'smtp') {
        $result['detail'] = 'MAIL_TRANSPORT is ' . $config['transport'] . ' and SMTP_PASS is '
            . ($config['pass_set'] ? 'set' : 'empty')
            . ', so the host mail program (Exim) sends the mail and the SMTP login is not used.'
            . ' Set MAIL_TRANSPORT=smtp and SMTP_PASS in backend/.env on the server, then check again.';
        return $result;
    }
    if (!$config['pass_set']) {
        $result['detail'] = 'SMTP_PASS is empty in backend/.env on the server, so the login cannot work.';
        return $result;
    }

    $smtp = new SMTP();
    $host = $config['secure'] === 'ssl' ? 'ssl://' . $config['host'] : $config['host'];

    try {
        if (!$smtp->connect($host, $config['port'], $config['timeout'])) {
            $result['detail'] = 'The connection to ' . $config['host'] . ':' . $config['port'] . ' failed.';
            return $result;
        }
        $smtp->hello(gethostname() ?: 'localhost');
        if ($config['secure'] === 'tls') {
            if (!$smtp->startTLS()) {
                $result['detail'] = 'The server refused STARTTLS on port ' . $config['port'] . '.';
                return $result;
            }
            $smtp->hello(gethostname() ?: 'localhost');
        }
        if (!$smtp->authenticate($config['user'], $config['pass'])) {
            $result['detail'] = 'The server refused the login for ' . $config['user']
                . '. Check SMTP_USER and SMTP_PASS in backend/.env on the server.';
            return $result;
        }
        $result['ok'] = true;
        $result['detail'] = 'The SMTP login works.';
    } catch (Throwable $e) {
        $result['detail'] = app_mail_failure_message($e);
    } finally {
        try {
            $smtp->quit();
        } catch (Throwable $e) {
            // The session may already be closed; nothing to do.
        }
    }

    return $result;
}

/**
 * Reports what backend/.env holds for the mail keys, without the values.
 * It shows a missing key, an empty key and a key that appears twice, because
 * a second, empty line silently wins over the first one.
 *
 * @return array{file:string, exists:bool, readable:bool, keys:array<string,array{count:int, state:string}>}
 */
function app_mail_env_diagnostics(): array
{
    $file = __DIR__ . '/../.env';
    $out = [
        'file' => 'backend/.env',
        'exists' => file_exists($file),
        'readable' => is_readable($file),
        'keys' => [],
    ];
    if (!$out['readable']) {
        return $out;
    }

    $wanted = [
        'MAIL_TRANSPORT', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE',
        'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'MAIL_FROM_NAME',
        'IMAP_HOST', 'IMAP_PORT', 'IMAP_SECURE', 'IMAP_USER', 'IMAP_PASS', 'IMAP_MAILBOX',
    ];

    $lines = file($file, FILE_IGNORE_NEW_LINES);
    foreach ($lines ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) {
            continue;
        }
        [$name, $value] = explode('=', $line, 2);
        $name = trim($name);
        if (!in_array($name, $wanted, true)) {
            continue;
        }
        $value = trim($value);
        $state = 'set';
        if ($value === '') {
            $state = 'empty';
        } elseif (str_contains($value, '#')) {
            $state = 'set, but has a # on the same line';
        } elseif (($value[0] === '"' && substr($value, -1) === '"')
            || ($value[0] === "'" && substr($value, -1) === "'")) {
            $state = 'set, inside quotes (the quotes become part of the value)';
        }

        if (isset($out['keys'][$name])) {
            $out['keys'][$name]['count']++;
            $out['keys'][$name]['state'] = 'appears more than once; the last line wins, it is ' . $state;
        } else {
            $out['keys'][$name] = ['count' => 1, 'state' => $state];
        }
    }

    return $out;
}

/**
 * IMAP settings for reading the admin mailbox (support@volut.online).
 *
 * Defaults to the SMTP mailbox on the same host (cPanel-style), so the inbox
 * works with no new settings when local mail delivery is used. Set IMAP_HOST
 * (e.g. imap.gmail.com) plus IMAP_USER/IMAP_PASS for a separate mailbox.
 */
function app_imap_config(): array
{
    $host = trim((string) get_env_var('IMAP_HOST', ''));
    if ($host === '') {
        $host = (string) get_env_var('SMTP_HOST', 'mail.volut.online');
    }
    $secure = strtolower(trim((string) get_env_var('IMAP_SECURE', 'ssl')));
    if ($secure !== 'ssl' && $secure !== 'tls' && $secure !== 'novalidate-cert' && $secure !== 'none') {
        $secure = 'ssl';
    }
    $port = (int) get_env_var('IMAP_PORT', 0);
    if ($port <= 0) {
        $port = $secure === 'tls' ? 143 : 993;
    }
    $user = trim((string) get_env_var('IMAP_USER', ''));
    if ($user === '') {
        $user = (string) get_env_var('SMTP_USER', 'support@volut.online');
    }
    $pass = (string) get_env_var('IMAP_PASS', '');
    if ($pass === '') {
        $pass = (string) get_env_var('SMTP_PASS', '');
    }
    $mailbox = trim((string) get_env_var('IMAP_MAILBOX', 'INBOX'));
    return [
        'host' => $host,
        'port' => $port,
        'secure' => $secure,
        'user' => $user,
        'pass' => $pass,
        'mailbox' => $mailbox !== '' ? $mailbox : 'INBOX',
        'has_pass' => $pass !== '',
    ];
}

/** Convert HTML mail to a readable plain-text body. */
function app_mail_html_to_text(string $html): string
{
    $text = preg_replace('#<(script|style)[^>]*>.*?</\1>#is', '', $html) ?? $html;
    $text = preg_replace('#<br\s*/?>|</(p|div|tr|li|h[1-6]|table)>#i', "\n\n", $text) ?? $text;
    $text = strip_tags($text);
    $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $text = preg_replace("/[ \t]+\n/", "\n", $text) ?? $text;
    $text = preg_replace("/\n{3,}/", "\n\n", $text) ?? $text;
    return trim($text);
}

/** Appends one line per mail attempt to backend/logs/mail.log. */
function log_mail_attempt(array $entry): void
{
    $logDir = __DIR__ . '/../logs';
    if (!is_dir($logDir)) {
        @mkdir($logDir, 0755, true);
    }
    $entry = ['time' => date('c')] + $entry;
    @file_put_contents(
        $logDir . '/mail.log',
        json_encode($entry, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n",
        FILE_APPEND | LOCK_EX
    );
}
