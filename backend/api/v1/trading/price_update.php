<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$symbol = strtoupper(sanitize_string($input['symbol'] ?? ''));
$price = $input['price'] ?? null;
if (!$symbol || !is_numeric($price) || (float)$price <= 0) {
    json_error('Valid symbol and price required', 400);
}

$stmt = $conn->prepare("UPDATE markets SET last_price = ?, last_price_updated_at = NOW() WHERE symbol = ? AND is_active = 1");
$stmt->bind_param("ds", $price, $symbol);
$stmt->execute();
$affected = $stmt->affected_rows;
$stmt->close();

if ($affected === 0) {
    json_error('Market not found', 404);
}
json_success('Price updated', ['symbol' => $symbol, 'price' => (float)$price]);
