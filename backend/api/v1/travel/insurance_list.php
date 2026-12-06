<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$stmt = $conn->prepare("SELECT policy_uid, plan, coverage_summary, premium_minor, currency, start_date, end_date, status, created_at FROM insurance_policies WHERE user_id = ? ORDER BY created_at DESC");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) $rows[] = $r;
$stmt->close();

$stmt = $conn->prepare("SELECT plan_id, provider, plan, coverage_summary, premium_minor, currency, region FROM insurance_catalog ORDER BY premium_minor ASC LIMIT 80");
$stmt->execute();
$res = $stmt->get_result();
$plans = [];
while ($r = $res->fetch_assoc()) {
    $r['premium_minor'] = (int) $r['premium_minor'];
    $plans[] = $r;
}
$stmt->close();

json_success('Policies retrieved', ['policies' => $rows, 'plans' => $plans]);
