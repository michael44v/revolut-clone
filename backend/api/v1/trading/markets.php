<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$stmt = $conn->prepare("SELECT market_uid, symbol, name, asset_type, base_asset, quote_currency, leverage_cap, tick_size, min_order_size, last_price, last_price_updated_at FROM markets WHERE is_active = 1 ORDER BY asset_type, symbol");
$stmt->execute();
$res = $stmt->get_result();
$markets = [];
while ($row = $res->fetch_assoc()) {
    $markets[] = $row;
}
$stmt->close();

json_success('Markets retrieved', ['markets' => $markets]);
EOF