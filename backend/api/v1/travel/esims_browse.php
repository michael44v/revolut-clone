<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$region = sanitize_string($input['region'] ?? ($input['country'] ?? ''));

$conn = get_db_connection();
$sql = "SELECT plan_id, country_region, plan_name, data_gb, validity_days, price_minor, currency FROM esim_catalog";
if ($region === '') {
    $stmt = $conn->prepare($sql . " ORDER BY country_region ASC, price_minor ASC LIMIT 120");
} else {
    $like = '%' . $region . '%';
    $stmt = $conn->prepare($sql . " WHERE country_region LIKE ? ORDER BY price_minor ASC LIMIT 120");
    $stmt->bind_param("s", $like);
}
$stmt->execute();
$res = $stmt->get_result();
$results = [];
while ($row = $res->fetch_assoc()) {
    $row['data_gb'] = (float) $row['data_gb'];
    $row['validity_days'] = (int) $row['validity_days'];
    $row['price_minor'] = (int) $row['price_minor'];
    $results[] = $row;
}
$stmt->close();

json_success('eSIM plans', ['plans' => $results]);
