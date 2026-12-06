<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$airport = strtoupper(sanitize_string($input['airport'] ?? ''));

$conn = get_db_connection();
$sql = "SELECT lounge_id, airport, lounge_name, city, country, price_minor, currency FROM lounge_catalog";
if ($airport === '') {
    $stmt = $conn->prepare($sql . " ORDER BY country ASC, airport ASC LIMIT 80");
} else {
    $stmt = $conn->prepare($sql . " WHERE airport = ? ORDER BY lounge_name ASC LIMIT 20");
    $stmt->bind_param("s", $airport);
}
$stmt->execute();
$res = $stmt->get_result();
$results = [];
while ($row = $res->fetch_assoc()) {
    $row['price_minor'] = (int) $row['price_minor'];
    $results[] = $row;
}
$stmt->close();

json_success('Lounges found', ['lounges' => $results]);
