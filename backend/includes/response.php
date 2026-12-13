<?php
/**
 * Procedural API JSON response helpers
 */

function log_header_value(string $name, int $max = 200): string {
    $raw = $_SERVER[$name] ?? '';
    if (!is_string($raw) || $raw === '') {
        return '';
    }
    $decoded = urldecode($raw);
    $value = trim(preg_replace('/\s+/', ' ', $decoded));
    return substr($value, 0, $max);
}

/**
 * Country, state, city and area for an IP address, cached per IP for a day.
 * Used when the app sends no GPS place (permission denied, web, first run).
 * A private or unknown IP simply returns empty strings.
 */
function ip_place(string $ip): array {
    $empty = ['country' => '', 'state' => '', 'city' => '', 'area' => ''];
    if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP)) {
        return $empty;
    }
    if (strpos($ip, ':') !== false) {
        $packed = @inet_pton(AF_INET6, $ip);
        $is6 = $packed !== false && (substr($packed, 0, 8) === "\x20\x01" || substr($packed, 0, 6) === "\x20\x01\x0d\xb8");
        if (!$is6 && strpos($ip, '::ffff:') === 0) {
            $ip = substr($ip, 7);
        } elseif (!$is6) {
            return $empty;
        }
    }
    if (strpos($ip, '.') !== false) {
        $octets = array_map('intval', explode('.', $ip));
        if (count($octets) === 4) {
            [$a, $b] = $octets;
            if ($a === 10 || $a === 127 || $a === 0 || ($a === 172 && $b >= 16 && $b <= 31) || ($a === 192 && $b === 168) || ($a === 169 && $b === 254)) {
                return $empty;
            }
        }
    }
    $cacheDir = __DIR__ . '/../logs/ipcache';
    if (!is_dir($cacheDir)) {
        @mkdir($cacheDir, 0755, true);
    }
    $cacheFile = $cacheDir . '/' . md5($ip) . '.json';
    if (is_file($cacheFile) && filemtime($cacheFile) > time() - 86400) {
        $cached = json_decode((string) @file_get_contents($cacheFile), true);
        if (is_array($cached)) {
            return [
                'country' => (string) ($cached['country'] ?? ''),
                'state' => (string) ($cached['state'] ?? ''),
                'city' => (string) ($cached['city'] ?? ''),
                'area' => (string) ($cached['area'] ?? ''),
            ];
        }
    }
    $url = 'http://ip-api.com/json/' . urlencode($ip) . '?fields=status,country,regionName,city,district,zip';
    $context = stream_context_create([
        'http' => [
            'method' => 'GET',
            'timeout' => 2,
            'ignore_errors' => true,
            'header' => "User-Agent: VolutLogs/1.0\r\n",
        ],
    ]);
    $body = @file_get_contents($url, false, $context);
    if ($body === false) {
        return $empty;
    }
    $data = json_decode((string) $body, true);
    if (!is_array($data) || ($data['status'] ?? '') !== 'success') {
        return $empty;
    }
    $place = [
        'country' => trim((string) ($data['country'] ?? '')),
        'state' => trim((string) ($data['regionName'] ?? '')),
        'city' => trim((string) ($data['city'] ?? '')),
        'area' => trim((string) (($data['district'] ?? '') !== '' ? $data['district'] : ($data['zip'] ?? ''))),
    ];
    @file_put_contents($cacheFile, json_encode($place), LOCK_EX);
    return $place;
}

function json_response(bool $success, string $message, $data = null, int $statusCode = 200): void {
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=UTF-8');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('X-XSS-Protection: 1; mode=block');

    $payload = [
        'success' => $success,
        'message' => $message,
        'data' => $data
    ];

    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    // Hand the response back to the client before the remaining work (request
    // logging and any deferred push notification) runs, so slow follow-up work
    // never holds the PHP worker and trips the host's resource limit (508).
    if (function_exists('fastcgi_finish_request')) {
        fastcgi_finish_request();
    } else {
        if (ob_get_level() > 0) {
            @ob_end_flush();
        }
        @flush();
    }

    // Append a request log entry for the admin dashboard.
    $logDir = __DIR__ . '/../logs';
    if (!is_dir($logDir)) {
        @mkdir($logDir, 0755, true);
    }
    $logFile = $logDir . '/requests.log';
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $latText = log_header_value('HTTP_X_LATITUDE', 30);
    $lonText = log_header_value('HTTP_X_LONGITUDE', 30);
    $latitude = is_numeric($latText) ? (float) $latText : null;
    $longitude = is_numeric($lonText) ? (float) $lonText : null;
    $country = log_header_value('HTTP_X_COUNTRY');
    $state = log_header_value('HTTP_X_STATE');
    $city = log_header_value('HTTP_X_CITY');
    $street = log_header_value('HTTP_X_STREET_ADDRESS', 160);
    $postalCode = log_header_value('HTTP_X_POSTAL_CODE', 20);
    if ($country === '' || $state === '' || $city === '') {
        $place = ip_place($ip);
        if ($country === '') $country = $place['country'];
        if ($state === '') $state = $place['state'];
        if ($city === '') $city = $place['city'];
        if ($street === '' && $place['area'] !== '') $street = $place['area'];
    }
    $logEntry = [
        'time' => date('c'),
        'method' => $_SERVER['REQUEST_METHOD'] ?? 'GET',
        'route' => parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/',
        'status' => $statusCode,
        'success' => $success,
        'message' => $message,
        'ip' => $ip,
        'ua' => $_SERVER['HTTP_USER_AGENT'] ?? '',
        'device' => log_header_value('HTTP_X_DEVICE_NAME'),
        'platform' => log_header_value('HTTP_X_DEVICE_PLATFORM', 20),
        'osVersion' => log_header_value('HTTP_X_DEVICE_OS', 40),
        'latitude' => $latitude,
        'longitude' => $longitude,
        'streetAddress' => $street,
        'city' => $city,
        'state' => $state,
        'country' => $country,
        'countryCode' => log_header_value('HTTP_X_COUNTRY_CODE', 8),
        'postalCode' => $postalCode,
    ];
    @file_put_contents($logFile, json_encode($logEntry, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND | LOCK_EX);

    exit;
}

function json_success(string $message = 'Success', $data = null, int $statusCode = 200): void {
    json_response(true, $message, $data, $statusCode);
}

function json_error(string $message = 'An error occurred', int $statusCode = 400, $data = null): void {
    json_response(false, $message, $data, $statusCode);
}

function get_json_input(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return $_POST;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}
