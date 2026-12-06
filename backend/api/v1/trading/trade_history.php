<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$asset = strtoupper(sanitize_string($input['asset'] ?? ($input['symbol'] ?? '')));
$side = strtolower(sanitize_string($input['side'] ?? ''));
$status = sanitize_string($input['status'] ?? '');
$from = sanitize_string($input['from'] ?? '');
$to = sanitize_string($input['to'] ?? '');
$limit = (int) ($input['limit'] ?? 50);
if ($limit < 1 || $limit > 200) $limit = 50;

$sql = "SELECT t.trade_uid, t.side, t.event_type, t.quantity, t.price, t.fee_minor, t.pnl_minor, t.currency, t.created_at,
        m.symbol, m.name AS market_name, p.leverage, p.status AS position_status
        FROM trades t
        JOIN markets m ON m.id = t.market_id
        LEFT JOIN positions p ON p.id = t.position_id
        WHERE t.user_id = ? ";
$params = [$user['id']];
$types = "i";
if ($asset !== '') { $sql .= "AND m.symbol = ? "; $params[] = $asset; $types .= "s"; }
if ($side !== '') { $sql .= "AND t.side = ? "; $params[] = $side; $types .= "s"; }
if ($from !== '') { $sql .= "AND t.created_at >= ? "; $params[] = $from; $types .= "s"; }
if ($to !== '') { $sql .= "AND t.created_at <= ? "; $params[] = $to; $types .= "s"; }
$sql .= "ORDER BY t.created_at DESC LIMIT ? ";
$params[] = $limit; $types .= "i";

$stmt = $conn->prepare($sql);
$stmt->bind_param($types, ...$params);
$stmt->execute();
$res = $stmt->get_result();
$trades = [];
while ($row = $res->fetch_assoc()) $trades[] = $row;
$stmt->close();

json_success('Trade history retrieved', ['trades' => $trades]);
EOF