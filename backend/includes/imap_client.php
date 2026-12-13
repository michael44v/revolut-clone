<?php
/**
 * Small IMAP client written in plain PHP.
 *
 * The shared host has no PHP imap extension, so the admin inbox cannot use
 * imap_open(). This client speaks the IMAP protocol over a normal TLS socket
 * with the PHP stream functions instead, so nothing must be installed.
 *
 * Settings come from app_imap_config() in includes/mailer.php:
 *   mail.volut.online, port 993, SSL, user support@volut.online.
 */

/** Quote a value for an IMAP command. */
function app_imap_quote(string $value): string
{
    return '"' . str_replace(['\\', '"'], ['\\\\', '\\"'], $value) . '"';
}

/** Read one response, including any {n} literals, until the tagged line. */
function app_imap_read_response($stream, string $tag): array
{
    $raw = '';
    while (!feof($stream)) {
        $line = fgets($stream);
        if ($line === false) {
            $meta = stream_get_meta_data($stream);
            if (!empty($meta['timed_out'])) {
                return ['ok' => false, 'raw' => $raw, 'status' => 'The mail server did not answer in time.'];
            }
            break;
        }
        $raw .= $line;
        // A line that ends with {len} is followed by len bytes of literal data.
        if (preg_match('/\{(\d+)\}\r?\n$/', $line, $m)) {
            $need = (int) $m[1];
            while ($need > 0) {
                $chunk = fread($stream, min(8192, $need));
                if ($chunk === false || $chunk === '') {
                    break;
                }
                $raw .= $chunk;
                $need -= strlen($chunk);
            }
            continue;
        }
        if (str_starts_with($line, $tag . ' ')) {
            $status = trim(substr($line, strlen($tag) + 1));
            return ['ok' => stripos($status, 'OK') === 0, 'raw' => $raw, 'status' => $status];
        }
    }
    return ['ok' => false, 'raw' => $raw, 'status' => 'The mail server closed the connection.'];
}

/** Send one command and read its full response. */
function app_imap_command(array &$conn, string $command): array
{
    $stream = $conn['stream'];
    $conn['tag'] = 'A' . ((int) substr($conn['tag'], 1) + 1);
    $tag = $conn['tag'];
    $written = @fwrite($stream, $tag . ' ' . $command . "\r\n");
    if ($written === false) {
        return ['ok' => false, 'raw' => '', 'status' => 'The connection to the mail server was lost.'];
    }
    return app_imap_read_response($stream, $tag);
}

/** Open one IMAP socket, with or without the certificate check. */
function app_imap_socket(array $config, bool $verifyPeer)
{
    $host = $config['host'];
    if ($config['secure'] !== 'tls' && $config['secure'] !== 'none') {
        $host = 'ssl://' . $host;
    }
    $errno = 0;
    $errstr = '';
    $context = stream_context_create(['ssl' => [
        'verify_peer' => $verifyPeer,
        'verify_peer_name' => $verifyPeer,
        'allow_self_signed' => !$verifyPeer,
        'SNI_enabled' => true,
        'peer_name' => $config['host'],
    ]]);
    return @stream_socket_client(
        $host . ':' . $config['port'],
        $errno,
        $errstr,
        15,
        STREAM_CLIENT_CONNECT,
        $context
    );
}

/**
 * Open the mailbox and log in.
 *
 * @return array{0: array|null, 1: string|null} [connection, error]
 */
function app_imap_connect(array $config): array
{
    if ($config['host'] === '' || $config['user'] === '' || !$config['has_pass']) {
        return [null, 'IMAP is not set up. Set IMAP_PASS (or SMTP_PASS) in backend/.env on the server.'];
    }
    $secure = $config['secure'];
    $stream = app_imap_socket($config, $secure !== 'novalidate-cert');
    if (!is_resource($stream)) {
        // Some hosts have no CA bundle for PHP, so the certificate check fails
        // even when the server is fine. Retry without the check, as the IMAP
        // "/novalidate-cert" option does.
        $stream = app_imap_socket($config, false);
    }
    if (!is_resource($stream)) {
        $last = error_get_last();
        $why = (string) ($last['message'] ?? '');
        return [null, 'Could not connect to ' . $config['host'] . ':' . $config['port'] . '. '
            . ($why !== '' ? $why : 'Check IMAP_HOST, IMAP_PORT and IMAP_SECURE.')];
    }
    stream_set_timeout($stream, 25);
    $greeting = fgets($stream);
    if ($greeting === false || stripos($greeting, '* OK') !== 0) {
        fclose($stream);
        return [null, 'The mail server did not greet the inbox connection on ' . $config['host'] . ':' . $config['port'] . '.'];
    }

    $conn = ['stream' => $stream, 'tag' => 'A0'];

    if ($secure === 'tls') {
        $start = app_imap_command($conn, 'STARTTLS');
        if (!$start['ok']) {
            fclose($stream);
            return [null, 'The mail server refused STARTTLS on port ' . $config['port'] . '.'];
        }
        if (!@stream_socket_enable_crypto($stream, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
            fclose($stream);
            return [null, 'The secure connection to ' . $config['host'] . ':' . $config['port'] . ' failed.'];
        }
    }

    $login = app_imap_command($conn, 'LOGIN ' . app_imap_quote($config['user']) . ' ' . app_imap_quote($config['pass']));
    if (!$login['ok']) {
        fclose($stream);
        $why = trim($login['status']);
        return [null, 'The mail server refused the login for ' . $config['user'] . '. Check IMAP_USER and IMAP_PASS (or SMTP_PASS) in backend/.env on the server.'
            . ($why !== '' ? ' Server said: ' . $why : '')];
    }

    $select = app_imap_command($conn, 'SELECT ' . app_imap_quote($config['mailbox']));
    if (!$select['ok']) {
        fclose($stream);
        return [null, 'The mailbox ' . $config['mailbox'] . ' could not be opened for ' . $config['user'] . '.'];
    }
    $conn['select'] = $select['raw'];

    return [$conn, null];
}

function app_imap_disconnect(?array $conn): void
{
    if ($conn === null || !isset($conn['stream'])) {
        return;
    }
    if (is_resource($conn['stream'])) {
        @fwrite($conn['stream'], $conn['tag'] . ' LOGOUT' . "\r\n");
        @fclose($conn['stream']);
    }
}

/** Total message count and unseen count from the SELECT response. */
function app_imap_counts(array $conn): array
{
    $total = 0;
    if (preg_match('/\* (\d+) EXISTS/', (string) ($conn['select'] ?? ''), $m)) {
        $total = (int) $m[1];
    }
    $unseen = null;
    if (preg_match('/\[UNSEEN (\d+)\]/', (string) ($conn['select'] ?? ''), $m)) {
        $unseen = (int) $m[1];
    }
    if ($unseen === null) {
        $search = app_imap_command($conn, 'UID SEARCH UNSEEN');
        if ($search['ok'] && preg_match('/\* SEARCH([\d ]*)/', $search['raw'], $m)) {
            $ids = preg_split('/\s+/', trim($m[1])) ?: [];
            $unseen = count(array_filter($ids, 'strlen'));
        }
    }
    return ['total' => $total, 'unseen' => (int) $unseen];
}

/** Folded header block into [lowercase name => value]. */
function app_mail_headers(string $raw): array
{
    $raw = str_replace("\r\n", "\n", $raw);
    $raw = preg_replace("/\n[ \t]+/", ' ', $raw) ?? $raw;
    $headers = [];
    foreach (explode("\n", $raw) as $line) {
        if (!str_contains($line, ':')) {
            continue;
        }
        [$name, $value] = explode(':', $line, 2);
        $headers[strtolower(trim($name))] = trim($value);
    }
    return $headers;
}

/** Decode =?charset?B|Q?...?= words (the imap extension is not available). */
function app_mail_decode_mime(string $value): string
{
    $value = preg_replace('/\?=\s+=\?/', '?==?', $value) ?? $value;
    return preg_replace_callback(
        '/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/',
        static function ($m) {
            $charset = strtoupper(trim($m[1]));
            $text = strtoupper($m[2]) === 'B'
                ? (string) base64_decode($m[3])
                : quoted_printable_decode(str_replace('_', ' ', $m[3]));
            if ($charset !== 'UTF-8' && $charset !== 'US-ASCII' && $charset !== '') {
                $converted = @iconv($charset, 'UTF-8//IGNORE', $text);
                if (is_string($converted)) {
                    $text = $converted;
                }
            }
            return $text;
        },
        $value
    ) ?? $value;
}

/** Split a message into [headers, body] at the first empty line. */
function app_mail_split(string $raw): array
{
    $raw = str_replace("\r\n", "\n", $raw);
    $pos = strpos($raw, "\n\n");
    if ($pos === false) {
        return [app_mail_headers($raw), ''];
    }
    return [app_mail_headers(substr($raw, 0, $pos)), substr($raw, $pos + 2)];
}

/** Content-Type / Content-Disposition parameters, e.g. boundary=, charset=. */
function app_mail_params(string $header): array
{
    $params = [];
    if (preg_match_all('/;\s*([a-zA-Z0-9_-]+)\s*=\s*("([^"]*)"|[^;]+)/', $header, $matches, PREG_SET_ORDER)) {
        foreach ($matches as $m) {
            $value = isset($m[3]) && $m[3] !== '' ? $m[3] : trim($m[2], " \t\"");
            $params[strtolower($m[1])] = $value;
        }
    }
    return $params;
}

function app_mail_mime_type(array $headers): string
{
    $type = strtolower((string) ($headers['content-type'] ?? 'text/plain'));
    return trim(explode(';', $type)[0]);
}

/** Decode one part body with its Content-Transfer-Encoding and charset. */
function app_mail_decode_part(array $headers, string $body): string
{
    $encoding = strtolower(trim((string) ($headers['content-transfer-encoding'] ?? '')));
    if ($encoding === 'base64') {
        $decoded = base64_decode(preg_replace('/\s+/', '', $body) ?? $body, true);
        $body = $decoded === false ? '' : $decoded;
    } elseif ($encoding === 'quoted-printable') {
        $body = quoted_printable_decode($body);
    }
    $charset = strtolower((string) (app_mail_params((string) ($headers['content-type'] ?? ''))['charset'] ?? ''));
    if ($charset !== '' && $charset !== 'utf-8' && $charset !== 'us-ascii') {
        $converted = @iconv($charset, 'UTF-8//IGNORE', $body);
        if (is_string($converted)) {
            $body = $converted;
        }
    }
    return $body;
}

/**
 * Collect the text and the attachment names of a message part.
 *
 * @return array{plain:string, html:string, attachments:array<int,array{name:string,mime:string}>}
 */
function app_mail_part_content(array $headers, string $body, int $depth = 0): array
{
    $type = app_mail_mime_type($headers);
    if ($depth < 6 && str_starts_with($type, 'multipart/')) {
        $boundary = (string) (app_mail_params((string) ($headers['content-type'] ?? ''))['boundary'] ?? '');
        if ($boundary === '') {
            return ['plain' => '', 'html' => '', 'attachments' => []];
        }
        $plain = '';
        $html = '';
        $attachments = [];
        // A leading boundary has no newline in front of it, so add one first.
        $chunks = preg_split('/\n--' . preg_quote($boundary, '/') . '[^\n]*/', "\n" . ltrim($body, "\n")) ?: [];
        array_shift($chunks); // text before the first boundary
        foreach ($chunks as $chunk) {
            $chunk = ltrim($chunk, "\n");
            if (trim($chunk) === '' || str_starts_with(trim($chunk), '--')) {
                continue; // closing boundary and epilogue
            }
            [$partHeaders, $partBody] = app_mail_split($chunk);
            $part = app_mail_part_content($partHeaders, $partBody, $depth + 1);
            $plain .= $part['plain'];
            $html .= $part['html'];
            $attachments = array_merge($attachments, $part['attachments']);
        }
        return ['plain' => $plain, 'html' => $html, 'attachments' => $attachments];
    }

    $disposition = strtolower((string) ($headers['content-disposition'] ?? ''));
    $params = app_mail_params($disposition !== '' ? $disposition : (string) ($headers['content-type'] ?? ''));
    $name = $params['filename'] ?? (app_mail_params((string) ($headers['content-type'] ?? ''))['name'] ?? '');

    if ($name !== '' || str_starts_with($disposition, 'attachment')) {
        return [
            'plain' => '',
            'html' => '',
            'attachments' => [[
                'name' => app_mail_decode_mime($name !== '' ? $name : 'attachment'),
                'mime' => $type,
            ]],
        ];
    }

    $text = app_mail_decode_part($headers, $body);
    if ($type === 'text/html') {
        return ['plain' => '', 'html' => $text, 'attachments' => []];
    }
    if ($type === 'text/plain' || $type === '') {
        return ['plain' => $text, 'html' => '', 'attachments' => []];
    }
    return ['plain' => '', 'html' => '', 'attachments' => []];
}

/** Full message from its raw text. */
function app_mail_parse_message(string $raw, int $uid): array
{
    [$headers, $body] = app_mail_split($raw);
    $fromName = '';
    $fromEmail = '';
    $fromHeader = (string) ($headers['from'] ?? '');
    if (preg_match('/^(.*)<([^>]+)>/', $fromHeader, $m)) {
        $fromName = app_mail_decode_mime(trim($m[1], " \"'"));
        $fromEmail = trim($m[2]);
    } elseif ($fromHeader !== '') {
        $fromEmail = trim($fromHeader);
    }
    $parts = app_mail_part_content($headers, $body);
    $text = trim($parts['plain']);
    if ($text === '' && $parts['html'] !== '') {
        $text = app_mail_html_to_text($parts['html']);
    }
    $subject = app_mail_decode_mime((string) ($headers['subject'] ?? ''));
    $date = '';
    if (!empty($headers['date'])) {
        $ts = @strtotime((string) $headers['date']);
        $date = $ts === false ? (string) $headers['date'] : gmdate('c', $ts);
    }
    $flat = str_replace(["\r", "\n"], ' ', $text);
    return [
        'uid' => $uid,
        'from' => $fromEmail,
        'fromName' => $fromName,
        'subject' => $subject !== '' ? $subject : '(no subject)',
        'date' => $date,
        'body' => $text,
        'preview' => function_exists('mb_substr') ? mb_substr($flat, 0, 160) : substr($flat, 0, 160),
        'attachments' => $parts['attachments'],
        'messageId' => trim((string) ($headers['message-id'] ?? ''), " \t<>"),
        'unseen' => false,
    ];
}

/**
 * Recent messages, newest first.
 *
 * @return array{0: array|null, 1: string|null} [['total'=>int,'unseen'=>int,'messages'=>array], error]
 */
function app_imap_list(array $config, int $limit = 30): array
{
    [$conn, $error] = app_imap_connect($config);
    if ($conn === null) {
        return [null, $error];
    }
    $counts = app_imap_counts($conn);
    $total = $counts['total'];
    $messages = [];
    if ($total > 0) {
        $limit = max(1, min(50, $limit));
        $from = max(1, $total - $limit + 1);
        $response = app_imap_command(
            $conn,
            'FETCH ' . $from . ':' . $total . ' (UID FLAGS BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)])'
        );
        if (!$response['ok']) {
            app_imap_disconnect($conn);
            return [null, 'The mailbox could not be read. Server said: ' . trim($response['status'])];
        }
        $raw = $response['raw'];
        $offset = 0;
        while (preg_match('/\* (\d+) FETCH \(/', $raw, $m, PREG_OFFSET_CAPTURE, $offset)) {
            $start = $m[0][1] + strlen($m[0][0]);
            if (!preg_match('/\{(\d+)\}\r?\n/', $raw, $lm, PREG_OFFSET_CAPTURE, $start)) {
                break;
            }
            $prefix = substr($raw, $start, $lm[0][1] - $start);
            $dataStart = $lm[0][1] + strlen($lm[0][0]);
            $headerRaw = substr($raw, $dataStart, (int) $lm[1][0]);
            $offset = $dataStart + (int) $lm[1][0];

            $uid = 0;
            if (preg_match('/UID (\d+)/i', $prefix, $um)) {
                $uid = (int) $um[1];
            }
            if ($uid <= 0) {
                continue;
            }
            $headers = app_mail_headers($headerRaw);
            $fromName = '';
            $fromEmail = '';
            $fromHeader = (string) ($headers['from'] ?? '');
            if (preg_match('/^(.*)<([^>]+)>/', $fromHeader, $fm)) {
                $fromName = app_mail_decode_mime(trim($fm[1], " \"'"));
                $fromEmail = trim($fm[2]);
            } elseif ($fromHeader !== '') {
                $fromEmail = trim($fromHeader);
            }
            $subject = app_mail_decode_mime((string) ($headers['subject'] ?? ''));
            $date = '';
            if (!empty($headers['date'])) {
                $ts = @strtotime((string) $headers['date']);
                $date = $ts === false ? (string) $headers['date'] : gmdate('c', $ts);
            }
            $messages[] = [
                'uid' => $uid,
                'from' => $fromEmail,
                'fromName' => $fromName,
                'subject' => $subject !== '' ? $subject : '(no subject)',
                'date' => $date,
                'unseen' => !preg_match('/\\\\Seen/i', $prefix),
                'messageId' => trim((string) ($headers['message-id'] ?? ''), " \t<>"),
            ];
        }
        $messages = array_reverse($messages);
    }
    app_imap_disconnect($conn);
    return [[
        'total' => $total,
        'unseen' => $counts['unseen'],
        'messages' => $messages,
    ], null];
}

/**
 * One full message by UID.
 *
 * @return array{0: array|null, 1: string|null} [message, error]
 */
function app_imap_message(array $config, int $uid): array
{
    [$conn, $error] = app_imap_connect($config);
    if ($conn === null) {
        return [null, $error];
    }
    $response = app_imap_command($conn, 'UID FETCH ' . $uid . ' (UID BODY.PEEK[])');
    if (!$response['ok']) {
        app_imap_disconnect($conn);
        return [null, 'The message could not be read. Server said: ' . trim($response['status'])];
    }
    $raw = $response['raw'];
    if (!preg_match('/\* \d+ FETCH \(/i', $raw, $m, PREG_OFFSET_CAPTURE)) {
        app_imap_disconnect($conn);
        return [null, 'Message not found.'];
    }
    $start = $m[0][1] + strlen($m[0][0]);
    if (!preg_match('/\{(\d+)\}\r?\n/', $raw, $lm, PREG_OFFSET_CAPTURE, $start)) {
        app_imap_disconnect($conn);
        return [null, 'The message body is empty.'];
    }
    $dataStart = $lm[0][1] + strlen($lm[0][0]);
    $messageRaw = substr($raw, $dataStart, (int) $lm[1][0]);
    // Mark the message as read now that it has been copied.
    app_imap_command($conn, 'UID STORE ' . $uid . ' +FLAGS (\Seen)');
    app_imap_disconnect($conn);
    return [app_mail_parse_message($messageRaw, $uid), null];
}

/** Mark a message as read. */
function app_imap_mark_seen(array $config, int $uid): bool
{
    [$conn, $error] = app_imap_connect($config);
    if ($conn === null) {
        return false;
    }
    $result = app_imap_command($conn, 'UID STORE ' . $uid . ' +FLAGS (\Seen)');
    app_imap_disconnect($conn);
    return $result['ok'];
}

/**
 * Connection check for the admin panel.
 */
function app_imap_status(array $config): array
{
    $base = [
        'host' => $config['host'],
        'port' => $config['port'],
        'secure' => $config['secure'],
        'user' => $config['user'],
        'mailbox' => $config['mailbox'],
        'has_pass' => $config['has_pass'],
        'configured' => $config['host'] !== '' && $config['user'] !== '' && $config['has_pass'],
        'total' => null,
        'unseen' => null,
    ];
    if (!$base['configured']) {
        return $base;
    }
    [$conn, $error] = app_imap_connect($config);
    if ($conn === null) {
        $base['configured'] = false;
        $base['error'] = $error;
        return $base;
    }
    $counts = app_imap_counts($conn);
    $base['total'] = $counts['total'];
    $base['unseen'] = $counts['unseen'];
    app_imap_disconnect($conn);
    return $base;
}
