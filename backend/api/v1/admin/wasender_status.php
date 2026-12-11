<?php
/**
 * GET  /api/v1/admin/wasender/status   -> probe only, sends nothing
 * POST /api/v1/admin/wasender/status   -> optional {phone, message} test send
 *
 * Admin-only. Shows exactly what the server sees for the Wasender
 * settings and whether this server can reach api.wasender.dev, so a
 * "backend did not call Wasender" report can be diagnosed from the
 * server side. The token value is never returned — only its length and
 * a short fingerprint to compare with the dashboard.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/sms_otp.php';

require_admin_user();

$token = wasender_token();
$out = [
    'tokenPresent' => $token !== '',
    'tokenLength' => strlen($token),
    'tokenFingerprint' => $token !== '' ? substr($token, 0, 12) . '…' . substr($token, -4) : null,
    'hashKeyPresent' => strlen(sms_otp_hash_key()) >= 32,
    'hashKeyLength' => strlen(sms_otp_hash_key()),
    'otpRequired' => sms_otp_required(),
    'useShellCurl' => wasender_enabled(),
    'curlExtension' => function_exists('curl_init'),
    'shellExecAvailable' => function_exists('shell_exec'),
    'disableFunctions' => get_cfg_var('disable_functions') ?: '',
    'phpVersion' => PHP_VERSION,
    'serverTime' => date('c'),
];

// Safe probe: GET /health against Wasender. A 401 without a token still
// proves this server can reach api.wasender.dev (DNS + TLS + outbound).
$healthStatus = null;
$healthError = '';
if ($out['curlExtension']) {
    $ch = curl_init('https://api.wasender.dev/health');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
        CURLOPT_USERAGENT => 'curl/8.0',
    ]);
    $body = curl_exec($ch);
    $healthError = curl_error($ch);
    $healthStatus = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($body !== false) {
        $decoded = json_decode((string) $body, true);
        $out['healthBody'] = is_array($decoded) ? substr(json_encode($decoded), 0, 400) : substr((string) $body, 0, 400);
    }
}
$out['healthStatus'] = $healthStatus;
$out['healthError'] = $healthError;
$out['serverCanReachWasender'] = $healthStatus !== null && $healthStatus > 0;
$out['lastSendLog'] = null;

$logFile = __DIR__ . '/../../../logs/sms_otp.log';
if (is_file($logFile)) {
    $lines = @file($logFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines) {
        $out['lastSendLog'] = json_decode($lines[count($lines) - 1], true);
    }
}

// Optional test send (admin only). Body: {phone, message}. The message
// defaults to a plain test so the admin can prove the round trip.
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $input = get_json_input();
    $phone = trim((string) ($input['phone'] ?? ''));
    $message = trim((string) ($input['message'] ?? ''));
    if ($message === '') {
        $message = 'Toto security!';
    }
    if ($phone === '') {
        json_error('phone is required for a test send', 400);
    }
    $sent = sms_gateway_send($phone, $message, 'admin-test');
    $out['testSend'] = ['ok' => $sent['ok'], 'error' => $sent['error']];
    http_response_code($sent['ok'] ? 200 : 502);
}

json_success('Wasender settings on this server', $out);
