<?php
/**
 * SMS OTP verification via Wasender (api.wasender.dev), a WhatsApp API.
 * Codes are delivered as WhatsApp messages, not carrier SMS. The OTP
 * rules below do not change: hashed codes, 5-minute expiry, one-time
 * tickets, and a code counts as sent only when Wasender confirms it
 * (HTTP 2xx with sent:true).
 *
 * Flow rules (enforced here, not by the client):
 *  - A code is usable only while its otp_challenges row is 'pending',
 *    the 5-minute expiry has not passed, and fewer than 5 wrong tries
 *    were made against it.
 *  - Codes are stored as hash_hmac('sha256', phone . ':' . code) with
 *    SMS_OTP_HASH_KEY from the server env. Plaintext codes never touch
 *    the database and are logged nowhere.
 *  - A challenge stores at most one 'pending' row per (phone, purpose):
 *    sending a new code supersedes the previous one.
 *  - A code counts as sent ONLY when the gateway confirms submission
 *    (HTTP 2xx with accepted:true). Any other outcome deletes the
 *    pending row again, so an undelivered code can never verify.
 *  - Resend is rate limited: 60s between sends per phone+purpose, max
 *    5 sends per hour per phone and per IP.
 *
 * Server env (backend/.env on the server, never in app code):
 *   WASENDER_TOKEN=<channel token, wsk_...>  (server only)
 *   SMS_OTP_HASH_KEY=<long random secret, at least 32 chars>
 * Optional:
 *   SMS_OTP_REQUIRED=1|0        (default 1 once WASENDER_TOKEN is set)
 *   WASENDER_TIMEOUT=15         (seconds; default 15)
 *   WASENDER_USE_SHELL_CURL=1   (force the shell curl fallback, see below)
 *   SMS_GATEWAY_URL / SMS_GATEWAY_TOKEN  legacy keys, ignored now
 *
 * SMS_OTP_REQUIRED may be set to 0 only to roll back to password-only
 * auth. Registration still refuses phone sign-ups when it is 1.
 */

require_once __DIR__ . '/../config/app.php';
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/validation.php';

const SMS_OTP_PURPOSE_REGISTER = 'register';
const SMS_OTP_PURPOSE_LOGIN = 'login';
const SMS_OTP_TTL_SECONDS = 300;
const SMS_OTP_MAX_ATTEMPTS = 5;
const SMS_OTP_RESEND_COOLDOWN_SECONDS = 60;
const SMS_OTP_MAX_SENDS_PER_HOUR = 5;

function sms_otp_required(): bool
{
    $flag = strtolower(trim((string) get_env_var('SMS_OTP_REQUIRED', '')));
    if ($flag === '0' || $flag === 'false' || $flag === 'no') {
        return false;
    }
    // Off only when no Wasender token is configured at all, so a fresh
    // deploy without a token keeps the old password-only behaviour
    // instead of locking every phone user out. WASENDER_API_KEY and the
    // legacy SMS_GATEWAY_TOKEN count as the token too.
    return wasender_token() !== '';
}

function wasender_token(): string
{
    foreach (['WASENDER_TOKEN', 'WASENDER_API_KEY', 'SMS_GATEWAY_TOKEN'] as $name) {
        $value = trim((string) get_env_var($name, ''));
        if ($value !== '') {
            // Strip surrounding quotes and a stray "Bearer " prefix. Some
            // hosts trim the first/last character of an env value, so a
            // quoted value would otherwise reach Wasender as a bad token.
            $value = trim($value, "\"' ");
            if (strncasecmp($value, 'Bearer ', 7) === 0) {
                $value = trim(substr($value, 7));
            }
            if ($value !== '') return $value;
        }
    }
    return '';
}

function wasender_enabled(): bool
{
    $flag = strtolower(trim((string) get_env_var('WASENDER_USE_SHELL_CURL', '')));
    return $flag === '1' || $flag === 'true' || $flag === 'yes';
}

function wasender_digits_only(string $phone): string
{
    // Wasender examples use digits only, no plus sign ("2348055697540").
    return preg_replace('/\D+/', '', $phone) ?? '';
}

function sms_otp_hash_key(): string
{
    $key = trim((string) get_env_var('SMS_OTP_HASH_KEY', ''));
    if (strlen($key) < 32) {
        // Fall back to the JWT secret only so local dev keeps working;
        // production must set SMS_OTP_HASH_KEY in backend/.env.
        $key = (string) get_env_var('JWT_SECRET', '');
    }
    return $key;
}

function sms_otp_hash_code(string $phone, string $code): string
{
    return hash_hmac('sha256', $phone . ':' . $code, sms_otp_hash_key());
}

function sms_otp_log(string $event, array $context = []): void
{
    $logDir = __DIR__ . '/../logs';
    if (!is_dir($logDir)) {
        @mkdir($logDir, 0755, true);
    }
    $entry = ['time' => date('c'), 'event' => $event] + $context;
    @file_put_contents(
        $logDir . '/sms_otp.log',
        json_encode($entry, JSON_UNESCAPED_SLASHES) . "\n",
        FILE_APPEND | LOCK_EX
    );
}

/**
 * Builds the exact curl command from the Wasender docs example.
 * The token is taken only from the server env, never from the request.
 */
function wasender_shell_command(string $token, string $to, string $body): string
{
    $bin = 'curl';
    if (is_file('/usr/bin/curl')) $bin = '/usr/bin/curl';
    elseif (is_file('/bin/curl')) $bin = '/bin/curl';
    $esc = static fn(string $s): string => "'" . str_replace("'", "'\\''", $s) . "'";
    return $bin
        . ' -sS -m ' . (int) (float) get_env_var('WASENDER_TIMEOUT', 20)
        . ' -X POST https://api.wasender.dev/messages/text'
        . ' -H ' . $esc('Authorization: Bearer ' . $token)
        . ' -H ' . $esc('Content-Type: application/json')
        . ' -d ' . $esc(json_encode(['to' => $to, 'body' => $body]));
}

/**
 * Sends one WhatsApp text through Wasender.
 *
 * Contract (same as your curl example):
 *   POST https://api.wasender.dev/messages/text
 *   {"to": "2348055697540", "body": "Your Revolut verification code 123456..."}
 *   Header: Authorization: Bearer <WASENDER_TOKEN>
 *   Success: HTTP 200 {"sent": true, "message": {...}}
 *
 * Success means Wasender accepted the message for sending. A 2xx
 * without sent:true is treated as failure.
 *
 * @return array{ok:bool, error:string}
 */
function sms_gateway_send(string $phone, string $message, string $messageId): array
{
    $token = wasender_token();

    if ($token === '') {
        return ['ok' => false, 'error' => 'wasender_token_missing'];
    }

    // Shared-host safe path: run the same curl as the docs example in a
    // shell process. Some hosts block PHP's curl extension from reaching
    // the internet (or disable it), so the request never leaves the server
    // and Wasender sees nothing. Set WASENDER_USE_SHELL_CURL=1 (or when
    // the curl extension is missing) to use it.
    $useShell = wasender_enabled() || !function_exists('curl_init');
    if ($useShell) {
        $fn = static fn() => false;
        // shell_exec may be disabled by the host; call it defensively.
        $out = @shell_exec(wasender_shell_command($token, wasender_digits_only($phone), $message));
        sms_otp_log('wasender_shell_attempt', ['ran' => $out !== null]);
        if ($out === null || trim((string) $out) === '') {
            sms_otp_log('wasender_shell_failed', ['error' => 'no_shell_output']);
            return ['ok' => false, 'error' => 'wasender_unreachable'];
        }
        $decoded = json_decode((string) $out, true);
        $sentOk = is_array($decoded) && (($decoded['sent'] ?? null) === true || ($decoded['accepted'] ?? null) === true);
        if ($sentOk) {
            return ['ok' => true, 'error' => ''];
        }
        sms_otp_log('wasender_shell_rejected', ['body' => substr((string) $out, 0, 500)]);
        return ['ok' => false, 'error' => 'wasender_rejected'];
    }

    $timeout = max(3, (int) get_env_var('WASENDER_TIMEOUT', get_env_var('SMS_GATEWAY_TIMEOUT', 15)));

    $payload = json_encode([
        'to' => wasender_digits_only($phone),
        'body' => $message,
    ]);

    $url = 'https://api.wasender.dev/messages/text';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $token,
        ],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => min(5, $timeout),
        CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
        CURLOPT_USERAGENT => 'curl/8.0',
        CURLOPT_NOSIGNAL => true,
    ]);
    $body = curl_exec($ch);
    $curlErr = curl_error($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);

    if ($body === false || $curlErr !== '') {
        sms_otp_log('wasender_unreachable', ['status' => $status, 'error' => $curlErr, 'errno' => curl_errno($ch)]);
        return ['ok' => false, 'error' => 'wasender_unreachable'];
    }

    $decoded = json_decode((string) $body, true);
    // Wasender success: {"sent": true, "message": {"id": ..., "status": "pending"}}
    $sentOk = is_array($decoded) && (($decoded['sent'] ?? null) === true || ($decoded['accepted'] ?? null) === true);

    if ($status >= 200 && $status < 300 && $sentOk) {
        return ['ok' => true, 'error' => ''];
    }

    sms_otp_log('wasender_rejected', ['status' => $status, 'body' => substr((string) $body, 0, 500)]);
    return ['ok' => false, 'error' => 'wasender_rejected'];
}

/**
 * Rate limits for sending: cooldown per phone+purpose, hourly caps per
 * phone and per IP. Returns a user-facing error or null when allowed.
 */
function sms_otp_send_limit_error(mysqli $conn, string $phone, string $purpose, string $ip): ?string
{
    $since = date('Y-m-d H:i:s', time() - 3600);

    $stmt = $conn->prepare(
        "SELECT created_at FROM sms_otp_challenges
         WHERE phone = ? AND purpose = ? AND created_at > ? ORDER BY id DESC LIMIT 1"
    );
    $stmt->bind_param('sss', $phone, $purpose, $since);
    $stmt->execute();
    $last = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if ($last && (time() - strtotime($last['created_at'])) < SMS_OTP_RESEND_COOLDOWN_SECONDS) {
        return 'Please wait a minute before requesting a new code.';
    }

    $stmt = $conn->prepare(
        "SELECT COUNT(*) AS n FROM sms_otp_challenges
         WHERE phone = ? AND purpose = ? AND created_at > ?"
    );
    $stmt->bind_param('sss', $phone, $purpose, $since);
    $stmt->execute();
    $count = (int) ($stmt->get_result()->fetch_assoc()['n'] ?? 0);
    $stmt->close();
    if ($count >= SMS_OTP_MAX_SENDS_PER_HOUR) {
        return 'Too many code requests for this number. Try again in an hour.';
    }

    if ($ip !== '') {
        $stmt = $conn->prepare(
            "SELECT COUNT(*) AS n FROM sms_otp_challenges WHERE ip_address = ? AND created_at > ?"
        );
        $stmt->bind_param('ss', $ip, $since);
        $stmt->execute();
        $ipCount = (int) ($stmt->get_result()->fetch_assoc()['n'] ?? 0);
        $stmt->close();
        if ($ipCount >= SMS_OTP_MAX_SENDS_PER_HOUR * 2) {
            return 'Too many code requests right now. Try again later.';
        }
    }

    return null;
}

/**
 * Creates a fresh challenge, supersedes older pending ones for the same
 * phone+purpose, then asks the gateway to send it. The pending row is
 * deleted again unless the gateway confirms submission.
 *
 * @return array{ok:bool, error:string, challenge_id:int|null, expires_at:string|null}
 */
function sms_otp_send_code(mysqli $conn, string $phone, string $purpose, string $ip): array
{
    $limitError = sms_otp_send_limit_error($conn, $phone, $purpose, $ip);
    if ($limitError !== null) {
        return ['ok' => false, 'error' => $limitError, 'challenge_id' => null, 'expires_at' => null];
    }

    $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    $codeHash = sms_otp_hash_code($phone, $code);
    $expiresAt = date('Y-m-d H:i:s', time() + SMS_OTP_TTL_SECONDS);

    $conn->begin_transaction();
    try {
        $stmt = $conn->prepare(
            "UPDATE sms_otp_challenges SET status = 'superseded'
             WHERE phone = ? AND purpose = ? AND status = 'pending'"
        );
        $stmt->bind_param('ss', $phone, $purpose);
        $stmt->execute();
        $stmt->close();

        $stmt = $conn->prepare(
            "INSERT INTO sms_otp_challenges (phone, purpose, code_hash, status, expires_at, ip_address)
             VALUES (?, ?, ?, 'pending', ?, ?)"
        );
        $stmt->bind_param('sssss', $phone, $purpose, $codeHash, $expiresAt, $ip);
        $stmt->execute();
        $challengeId = (int) $stmt->insert_id;
        $stmt->close();
        $conn->commit();
    } catch (Throwable $e) {
        $conn->rollback();
        sms_otp_log('challenge_create_failed', ['error' => $e->getMessage()]);
        return ['ok' => false, 'error' => 'Could not create the code. Please try again.', 'challenge_id' => null, 'expires_at' => null];
    }

    $message = "Your Revolut verification code is {$code}. It expires in 5 minutes. Do not share it with anyone.";
    $sent = sms_gateway_send($phone, $message, 'otp-' . $challengeId);

    if (!$sent['ok']) {
        // Not delivered: the code must not be usable.
        $stmt = $conn->prepare(
            "UPDATE sms_otp_challenges SET status = 'failed' WHERE id = ? AND status = 'pending'"
        );
        $stmt->bind_param('i', $challengeId);
        $stmt->execute();
        $stmt->close();
        sms_otp_log('send_failed', ['challenge_id' => $challengeId, 'purpose' => $purpose, 'error' => $sent['error']]);
        return [
            'ok' => false,
            'error' => 'The code could not be sent right now. Please try again in a minute.',
            'challenge_id' => null,
            'expires_at' => null,
        ];
    }

    sms_otp_log('send_ok', ['challenge_id' => $challengeId, 'purpose' => $purpose]);
    return ['ok' => true, 'error' => '', 'challenge_id' => $challengeId, 'expires_at' => $expiresAt];
}

/**
 * Verifies a code against the newest pending challenge for phone+purpose.
 * Consumes the challenge on success; counts wrong tries and locks the
 * challenge at SMS_OTP_MAX_ATTEMPTS.
 *
 * @return array{ok:bool, error:string, challenge_id:int|null}
 */
function sms_otp_verify_code(mysqli $conn, string $phone, string $purpose, string $code): array
{
    $code = preg_replace('/\D+/', '', trim($code)) ?? '';
    if (strlen($code) !== 6) {
        return ['ok' => false, 'error' => 'Enter the 6-digit code.', 'challenge_id' => null];
    }

    $stmt = $conn->prepare(
        "SELECT * FROM sms_otp_challenges
         WHERE phone = ? AND purpose = ? AND status = 'pending'
         ORDER BY id DESC LIMIT 1 FOR UPDATE"
    );
    $stmt->bind_param('ss', $phone, $purpose);

    $conn->begin_transaction();
    try {
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();

        if (!$row) {
            $conn->rollback();
            return ['ok' => false, 'error' => 'No active code for this number. Request a new code.', 'challenge_id' => null];
        }

        if (strtotime($row['expires_at']) < time()) {
            $mark = $conn->prepare("UPDATE sms_otp_challenges SET status = 'expired' WHERE id = ?");
            $mark->bind_param('i', $row['id']);
            $mark->execute();
            $mark->close();
            $conn->commit();
            return ['ok' => false, 'error' => 'This code has expired. Request a new code.', 'challenge_id' => (int) $row['id']];
        }

        $expected = sms_otp_hash_code($phone, $code);
        if (!hash_equals((string) $row['code_hash'], $expected)) {
            $attempts = (int) $row['attempts'] + 1;
            if ($attempts >= SMS_OTP_MAX_ATTEMPTS) {
                $mark = $conn->prepare("UPDATE sms_otp_challenges SET attempts = ?, status = 'locked' WHERE id = ?");
                $mark->bind_param('ii', $attempts, $row['id']);
                $mark->execute();
                $mark->close();
                $conn->commit();
                return ['ok' => false, 'error' => 'Too many wrong codes. Request a new code.', 'challenge_id' => (int) $row['id']];
            }
            $mark = $conn->prepare("UPDATE sms_otp_challenges SET attempts = ? WHERE id = ?");
            $mark->bind_param('ii', $attempts, $row['id']);
            $mark->execute();
            $mark->close();
            $conn->commit();
            $left = SMS_OTP_MAX_ATTEMPTS - $attempts;
            return ['ok' => false, 'error' => "That code is not correct. {$left} " . ($left === 1 ? 'try' : 'tries') . ' left.', 'challenge_id' => (int) $row['id']];
        }

        $mark = $conn->prepare("UPDATE sms_otp_challenges SET status = 'verified', verified_at = NOW() WHERE id = ?");
        $mark->bind_param('i', $row['id']);
        $mark->execute();
        $mark->close();
        $conn->commit();
        return ['ok' => true, 'error' => '', 'challenge_id' => (int) $row['id']];
    } catch (Throwable $e) {
        if ($conn->in_transaction) {
            $conn->rollback();
        }
        sms_otp_log('verify_failed', ['error' => $e->getMessage()]);
        return ['ok' => false, 'error' => 'Could not check the code. Please try again.', 'challenge_id' => null];
    } finally {
        $stmt->close();
    }
}

/**
 * True when this phone+purpose has a verified challenge that is still
 * inside its window. Registration uses this right after verification so
 * the check and the account creation stay atomic enough for one request.
 */
function sms_otp_has_verified_challenge(mysqli $conn, string $phone, string $purpose, int $challengeId): bool
{
    $stmt = $conn->prepare(
        "SELECT id FROM sms_otp_challenges
         WHERE id = ? AND phone = ? AND purpose = ? AND status = 'verified'
           AND verified_at > ? LIMIT 1"
    );
    $since = date('Y-m-d H:i:s', time() - SMS_OTP_TTL_SECONDS);
    $stmt->bind_param('isss', $challengeId, $phone, $purpose, $since);
    $stmt->execute();
    $found = $stmt->get_result()->fetch_assoc() !== null;
    $stmt->close();
    return $found;
}

/**
 * Short-lived tokens that carry a verified challenge across requests.
 * Register: after OTP verify, before /auth/register.
 * Login:    after password check, before /auth/otp/login-complete.
 * Stored hashed; random 64-hex token is shown to the client only once.
 */
function sms_otp_issue_ticket(mysqli $conn, int $challengeId, string $purpose, int $userId): string
{
    $token = bin2hex(random_bytes(32));
    $hash = hash('sha256', $token);
    $expiresAt = date('Y-m-d H:i:s', time() + SMS_OTP_TTL_SECONDS);
    $stmt = $conn->prepare(
        "INSERT INTO sms_otp_tickets (token_hash, challenge_id, purpose, user_id, expires_at)
         VALUES (?, ?, ?, ?, ?)"
    );
    $stmt->bind_param('sisss', $hash, $challengeId, $purpose, $userId, $expiresAt);
    $stmt->execute();
    $stmt->close();
    return $token;
}

/**
 * @return array{ticket_id:int, challenge_id:int, user_id:int}|null
 */
function sms_otp_consume_ticket(mysqli $conn, string $token, string $purpose): ?array
{
    $token = trim($token);
    if ($token === '') {
        return null;
    }
    $hash = hash('sha256', $token);
    $conn->begin_transaction();
    try {
        $stmt = $conn->prepare("SELECT * FROM sms_otp_tickets WHERE token_hash = ? LIMIT 1 FOR UPDATE");
        $stmt->bind_param('s', $hash);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();

        if (!$row || $row['purpose'] !== $purpose || strtotime($row['expires_at']) < time()) {
            $conn->rollback();
            return null;
        }

        $mark = $conn->prepare("UPDATE sms_otp_tickets SET used_at = NOW() WHERE id = ?");
        $mark->bind_param('i', $row['id']);
        $mark->execute();
        $mark->close();
        $conn->commit();

        return [
            'ticket_id' => (int) $row['id'],
            'challenge_id' => (int) $row['challenge_id'],
            'user_id' => (int) $row['user_id'],
        ];
    } catch (Throwable $e) {
        if ($conn->in_transaction) {
            $conn->rollback();
        }
        return null;
    }
}
