<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$stmt = $conn->prepare("SELECT offer_id, title, description, category, partner, country, points_cost, cashback_minor, currency FROM reward_offers ORDER BY points_cost ASC LIMIT 200");
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) {
    $r['points_cost'] = (int) $r['points_cost'];
    $r['cashback_minor'] = (int) $r['cashback_minor'];
    $rows[] = $r;
}
$stmt->close();

json_success('Reward offers retrieved', ['offers' => $rows]);
