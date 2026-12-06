<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$city = sanitize_string($input['city'] ?? ($input['q'] ?? ''));
$checkIn = sanitize_string($input['checkIn'] ?? '');
$checkOut = sanitize_string($input['checkOut'] ?? '');
$guests = (int) ($input['guests'] ?? 1);

$conn = get_db_connection();
$sql = "SELECT hotel_id, name, city, country, rating, price_minor, currency, image FROM hotel_catalog";
if ($city === '') {
    $stmt = $conn->prepare($sql . " ORDER BY rating DESC, price_minor ASC LIMIT 60");
} else {
    $like = '%' . $city . '%';
    $stmt = $conn->prepare($sql . " WHERE city LIKE ? OR country LIKE ? OR name LIKE ? ORDER BY rating DESC, price_minor ASC LIMIT 60");
    $stmt->bind_param("sss", $like, $like, $like);
}
$stmt->execute();
$res = $stmt->get_result();
$results = [];
while ($row = $res->fetch_assoc()) {
    $row['rating'] = (float) $row['rating'];
    $row['price_minor'] = (int) $row['price_minor'];
    $results[] = $row;
}
$stmt->close();

json_success('Hotels found', ['hotels' => $results, 'checkIn' => $checkIn, 'checkOut' => $checkOut, 'guests' => $guests]);
