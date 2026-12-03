<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$tables = ['users','wallets','transactions','cards','crypto_holdings','exchange_rates','ledger_entries','notifications','transfer_requests','user_2fa','user_pins','user_sessions','user_settings'];
$counts = [];
foreach ($tables as $t) {
    $res = $conn->query("SELECT COUNT(*) AS c FROM `{$t}`");
    $counts[$t] = $res ? (int) ($res->fetch_assoc()['c'] ?? 0) : 0;
    if ($res) $res->free();
}

// Recent errors from request log.
$logFile = __DIR__ . '/../../../logs/requests.log';
$errors24h = 0;
$total24h = 0;
if (is_file($logFile)) {
    $lines = file($logFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    $since = time() - 86400;
    foreach ($lines as $line) {
        $e = json_decode($line, true);
        if (!is_array($e)) continue;
        $ts = strtotime($e['time'] ?? '');
        if ($ts === false || $ts < $since) continue;
        $total24h++;
        if ((int) ($e['status'] ?? 0) >= 400) $errors24h++;
    }
}

json_success('Metrics retrieved', [
    'counts' => $counts,
    'requests24h' => $total24h,
    'errors24h' => $errors24h,
]);
