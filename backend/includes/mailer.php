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
 *   MAIL_FROM_NAME=Revolut Support
 *
 * With no SMTP_PASS the host's local mail program (Exim) is used instead, so
 * sending works before a mailbox password is added to the server .env.
 */

require_once __DIR__ . '/../config/app.php';
require_once __DIR__ . '/../vendor/PHPMailer/src/Exception.php';
require_once __DIR__ . '/../vendor/PHPMailer/src/SMTP.php';
require_once __DIR__ . '/../vendor/PHPMailer/src/PHPMailer.php';

use PHPMailer\PHPMailer\PHPMailer;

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

    return [
        'transport' => $transport,
        'host' => (string) get_env_var('SMTP_HOST', 'mail.volut.online'),
        'port' => (int) get_env_var('SMTP_PORT', 587),
        'secure' => $secure,
        'user' => (string) get_env_var('SMTP_USER', $fromEmail),
        'pass' => $pass,
        'from_email' => $fromEmail,
        'from_name' => (string) get_env_var('MAIL_FROM_NAME', 'Revolut Support'),
        'timeout' => (int) get_env_var('SMTP_TIMEOUT', 20),
    ];
}

/** Wraps plain text in the mail template used for admin messages. */
function app_mail_html(string $text): string
{
    $safe = nl2br(htmlspecialchars($text, ENT_QUOTES, 'UTF-8'), false);

    return '<!doctype html><html><body style="margin:0;padding:24px;background:#0b0d14;font-family:Arial,Helvetica,sans-serif;">'
        . '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px;color:#111827;font-size:15px;line-height:1.6;">'
        . $safe
        . '</div></body></html>';
}

/**
 * Send one message.
 *
 * @param array|null $attachment ['path' => string, 'name' => string]
 * @return array{transport:string, message_id:string}
 */
function send_app_mail(
    string $toEmail,
    string $toName,
    string $subject,
    string $bodyText,
    ?array $attachment = null
): array {
    $config = app_mail_config();

    $mail = new PHPMailer(true);
    $mail->CharSet = 'UTF-8';
    $mail->isHTML(true);
    $mail->Subject = $subject;
    $mail->Body = app_mail_html($bodyText);
    $mail->AltBody = $bodyText;
    $mail->setFrom($config['from_email'], $config['from_name']);
    $mail->addReplyTo($config['from_email'], $config['from_name']);
    $mail->addAddress($toEmail, $toName);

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
        $mail->addAttachment((string) $attachment['path'], (string) $attachment['name']);
    }

    $mail->send();

    return [
        'transport' => $config['transport'],
        'message_id' => (string) $mail->getLastMessageID(),
    ];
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
