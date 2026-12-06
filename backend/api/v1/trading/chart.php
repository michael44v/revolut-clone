<?php
/**
 * POST /api/v1/trading/chart
 *   { symbol }
 *
 * Returns the last hour of one-minute prices for a market and advances the
 * market by one small, bounded simulated tick. The tick keeps the in-app
 * chart, market chips, position PnL and order prices moving together in a
 * demo environment where no external price worker is configured.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();
$symbol = strtoupper(sanitize_string($input['symbol'] ?? 'BTC'));

$baselines = [
    'BTC' => 97000.0,
    'ETH' => 3400.0,
    'SOL' => 190.0,
    'SPY' => 590.0,
    'QQQ' => 520.0,
    'VTI' => 290.0,
];

$stmt = $conn->prepare("SELECT id, symbol, last_price FROM markets WHERE symbol = ? AND is_active = 1 LIMIT 1");
$stmt->bind_param("s", $symbol);
$stmt->execute();
$market = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$market) {
    json_error('Market not found', 404);
}

$baseline = $baselines[$market['symbol']] ?? 100.0;
$last = (float) ($market['last_price'] ?? 0);
if ($last <= 0) {
    $last = $baseline;
}

// Bounded random walk: at most +/-0.12% per tick, never more than 10% away
// from the asset's baseline.
$drift = ((mt_rand() / mt_getrandmax()) - 0.5) * 0.0024;
$next = $last * (1 + $drift);
$next = max($baseline * 0.9, min($baseline * 1.1, $next));
$next = round($next, 8);

$stmt = $conn->prepare("UPDATE markets SET last_price = ?, last_price_updated_at = NOW() WHERE id = ?");
$stmt->bind_param("di", $next, $market['id']);
$stmt->execute();
$stmt->close();

$stmt = $conn->prepare("INSERT INTO market_candles (symbol, price, recorded_at) VALUES (?, ?, NOW())");
$stmt->bind_param("sd", $symbol, $next);
$stmt->execute();
$stmt->close();

// Keep the table small; only clean up occasionally.
if (mt_rand(1, 20) === 1) {
    $conn->query("DELETE FROM market_candles WHERE recorded_at < DATE_SUB(NOW(), INTERVAL 2 DAY)");
}

$stmt = $conn->prepare("SELECT price, recorded_at FROM market_candles WHERE symbol = ? AND recorded_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR) ORDER BY recorded_at ASC LIMIT 240");
$stmt->bind_param("s", $symbol);
$stmt->execute();
$res = $stmt->get_result();
$candles = [];
while ($row = $res->fetch_assoc()) {
    $candles[] = ['p' => (float) $row['price'], 't' => $row['recorded_at']];
}
$stmt->close();

// Backfill a readable hour on first view so the chart is never a single dot.
if (count($candles) < 30) {
    $backfill = [];
    $walk = $next;
    $minutes = 45;
    for ($i = $minutes; $i >= 1; $i--) {
        $step = ((mt_rand() / mt_getrandmax()) - 0.5) * 0.0016;
        $walk = $walk * (1 - $step);
        $walk = max($baseline * 0.9, min($baseline * 1.1, $walk));
        $backfill[] = [round($walk, 8), $i];
    }

    $stmt = $conn->prepare("INSERT INTO market_candles (symbol, price, recorded_at) VALUES (?, ?, DATE_SUB(NOW(), INTERVAL ? MINUTE))");
    foreach ($backfill as $point) {
        $price = $point[0];
        $offset = $point[1];
        $stmt->bind_param("sdi", $symbol, $price, $offset);
        $stmt->execute();
    }
    $stmt->close();

    $stmt = $conn->prepare("SELECT price, recorded_at FROM market_candles WHERE symbol = ? AND recorded_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR) ORDER BY recorded_at ASC LIMIT 240");
    $stmt->bind_param("s", $symbol);
    $stmt->execute();
    $res = $stmt->get_result();
    $candles = [];
    while ($row = $res->fetch_assoc()) {
        $candles[] = ['p' => (float) $row['price'], 't' => $row['recorded_at']];
    }
    $stmt->close();
}

// Downsample to at most 60 points for a smooth mobile chart.
if (count($candles) > 60) {
    $step = count($candles) / 60;
    $sampled = [];
    for ($i = 0; $i < 60; $i++) {
        $sampled[] = $candles[(int) floor($i * $step)];
    }
    $sampled[] = $candles[count($candles) - 1];
    $candles = $sampled;
}

$prices = array_column($candles, 'p');
$first = $prices[0] ?? $next;
$changePct = $first > 0 ? (($next - $first) / $first) * 100 : 0.0;

json_success('Chart data', [
    'symbol' => $symbol,
    'price' => $next,
    'changePct' => round($changePct, 4),
    'high' => $prices ? max($prices) : $next,
    'low' => $prices ? min($prices) : $next,
    'points' => $candles,
    'updatedAt' => gmdate('c'),
]);
