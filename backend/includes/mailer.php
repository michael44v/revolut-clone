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
 *   MAIL_CTA_LABEL=Login            (button in the mail; empty hides it)
 *   MAIL_CTA_URL=                   (button link; default app login page)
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
        'from_email' => $fromEmail,
        'from_name' => (string) get_env_var('MAIL_FROM_NAME', 'Revolut Support'),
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

    // Wordmark.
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
    $mail->Body = app_mail_html($bodyText, $subject, $attachment !== null);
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
        // Inline image, shown in the mail body (cid:mailimage).
        $mail->addEmbeddedImage(
            (string) $attachment['path'],
            'mailimage',
            (string) $attachment['name']
        );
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
