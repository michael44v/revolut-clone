<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();
$statusFilter = sanitize_string($input['status'] ?? 'open');

$sql = "SELECT p.position_uid, p.side, p.leverage, p.size, p.entry_price, p.margin_minor, p.margin_currency,
        p.stop_loss, p.take_profit, p.liquidation_price, p.status, p.realized_pnl_minor, p.fees_minor, p.opened_at, p.closed_at,
        m.symbol, m.last_price AS current_price
        FROM positions p JOIN markets m ON m.id = p.market_id
        WHERE p.user_id = ? ";
$params = [$user['id']];
$types = "i";
if ($statusFilter !== '' && $statusFilter !== 'all') {
    $sql .= "AND p.status = ? ";
    $params[] = $statusFilter;
    $types .= "s";
}
$sql .= "ORDER BY p.opened_at DESC";

$stmt = $conn->prepare($sql);
$stmt->bind_param($types, ...$params);
$stmt->execute();
$res = $stmt->get_result();
$positions = [];
while ($row = $res->fetch_assoc()) {
    $entry = (float)$row['entry_price'];
    $cur = (float)($row['current_price'] ?? $entry);
    $size = (float)$row['size'];
    $side = $row['side'];
    $lev = (int)$row['leverage'];
    if ($side === 'long') {
        $pnlUsd = ($cur - $entry) * $size;
    } else {
        $pnlUsd = ($entry - $cur) * $size;
    }
    $row['unrealized_pnl_usd'] = round($pnlUsd, 8);
    $row['unrealized_pnl_minor'] = (int) round($pnlUsd * 100);
    $row['current_price'] = $cur;

    // Return on the margin posted for this position, so the trade screen can
    // show live P&L as both dollars and a percentage.
    $marginCurrency = $row['margin_currency'] ?? 'USD';
    $marginMinor = (int) $row['margin_minor'];
    $marginUsd = $marginCurrency === 'USD' ? $marginMinor / 100 : 0.0;
    $row['margin_usd'] = round($marginUsd, 2);
    $row['pnl_pct'] = $marginUsd > 0 ? round(($pnlUsd / $marginUsd) * 100, 2) : 0.0;

    $positions[] = $row;
}
$stmt->close();

json_success('Positions retrieved', ['positions' => $positions]);
