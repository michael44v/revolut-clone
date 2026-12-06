<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$stmt = $conn->prepare("SELECT esim_uid, country_region, plan_name, data_gb, validity_days, price_minor, currency, activation_code, qr_payload, status, purchased_at FROM esims WHERE user_id = ? ORDER BY purchased_at DESC");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) $rows[] = $r;
$stmt->close();
json_success('eSIMs retrieved', ['esims' => $rows]);
