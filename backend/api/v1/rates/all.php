<?php
/**
 * GET /api/v1/rates/all
 *
 * Everything the market watch modal shows, ticking on every request:
 *   · 12 fiat currencies quoted in USD (from exchange_rates)
 *   · 5 crypto markets
 *   · 15 stock markets
 *
 * Market prices advance with the same bounded simulated walk used by
 * /trading/chart, so the modal, the chart and position P&L agree.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/wallet_functions.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$fiatSymbols = [
    'USD' => '$', 'EUR' => '€', 'GBP' => '£', 'CAD' => 'C$', 'AUD' => 'A$', 'CHF' => 'Fr',
    'JPY' => '¥', 'CNY' => '¥', 'INR' => '₹', 'SGD' => 'S$', 'AED' => 'د.إ', 'ZAR' => 'R',
];

$result = $conn->query("SELECT base_currency, quote_currency, rate, change_percentage, is_up, updated_at FROM exchange_rates WHERE quote_currency = 'USD'");
$fiatByCode = [];
if ($result) {
    while ($row = $result->fetch_assoc()) {
        $fiatByCode[$row['base_currency']] = $row;
    }
}

$currencies = [];
foreach ($fiatSymbols as $code => $symbol) {
    $row = $fiatByCode[$code] ?? null;
    $rate = $row ? (float) $row['rate'] : 1.0;
    $currencies[] = [
        'code' => $code,
        'symbol' => $symbol,
        'pair' => $code . '/USD',
        'rate' => $code === 'USD' ? 1.0 : round($rate, 6),
        'change' => $row['change_percentage'] ?? '0.00%',
        'isUp' => $row ? (bool) $row['is_up'] : true,
        'updatedAt' => $row ? date('c', strtotime($row['updated_at'])) : date('c'),
    ];
}

$baselines = [
    'BTC' => 97000.0, 'ETH' => 3400.0, 'SOL' => 190.0, 'XRP' => 2.31, 'ADA' => 0.92,
    'AAPL' => 232.0, 'MSFT' => 420.0, 'NVDA' => 138.0, 'AMZN' => 205.0, 'GOOGL' => 175.0,
    'META' => 590.0, 'TSLA' => 340.0, 'NFLX' => 890.0, 'AMD' => 140.0, 'JPM' => 240.0,
    'V' => 310.0, 'DIS' => 110.0, 'KO' => 62.0, 'BA' => 180.0, 'INTC' => 22.0,
];

$stmt = $conn->prepare("SELECT id, symbol, name, asset_type, last_price, last_price_updated_at FROM markets WHERE is_active = 1 AND asset_type IN ('crypto','stock') ORDER BY asset_type, symbol");
$stmt->execute();
$res = $stmt->get_result();

$markets = [];
while ($row = $res->fetch_assoc()) {
    $baseline = $baselines[$row['symbol']] ?? 100.0;
    $last = (float) ($row['last_price'] ?? 0);
    if ($last <= 0) {
        $last = $baseline;
    }

    $drift = ((mt_rand() / mt_getrandmax()) - 0.5) * 0.0024;
    $next = $last * (1 + $drift);
    $next = max($baseline * 0.9, min($baseline * 1.1, $next));
    $next = round($next, 8);

    $upd = $conn->prepare("UPDATE markets SET last_price = ?, last_price_updated_at = NOW() WHERE id = ?");
    $upd->bind_param("di", $next, $row['id']);
    $upd->execute();
    $upd->close();

    $changePct = $baseline > 0 ? (($next - $baseline) / $baseline) * 100 : 0.0;

    $markets[] = [
        'symbol' => $row['symbol'],
        'name' => $row['name'],
        'assetType' => $row['asset_type'],
        'price' => $next,
        'changePct' => round($changePct, 2),
        'isUp' => $changePct >= 0,
        'updatedAt' => gmdate('c'),
    ];
}
$stmt->close();

$crypto = array_values(array_filter($markets, static fn($m) => $m['assetType'] === 'crypto'));
$stocks = array_values(array_filter($markets, static fn($m) => $m['assetType'] === 'stock'));

json_success('Live rates retrieved', [
    'currencies' => $currencies,
    'crypto' => $crypto,
    'stocks' => $stocks,
    'updatedAt' => gmdate('c'),
]);
