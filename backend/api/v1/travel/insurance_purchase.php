<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/rewards_functions.php';

$user = require_authenticated_user();

$conn = get_db_connection();
$input = get_json_input();
$plan = sanitize_string($input['plan'] ?? '');
$coverage = sanitize_string($input['coverage'] ?? '');
$premiumMinor = (int) ($input['premiumMinor'] ?? 0);
$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));
$start = sanitize_string($input['startDate'] ?? '');
$end = sanitize_string($input['endDate'] ?? '');

$policyUid = 'pol_' . bin2hex(random_bytes(8));
$stmt = $conn->prepare("INSERT INTO insurance_policies (policy_uid, user_id, provider, plan, coverage_summary, premium_minor, currency, start_date, end_date, status) VALUES (?,?,?,?,?,?,?,?,?,?)");
$status = 'active';
$provider = 'mock';
$stmt->bind_param("sisssissss", $policyUid, $user['id'], $provider, $plan, $coverage, $premiumMinor, $currency, $start, $end, $status);
$stmt->execute();
$stmt->close();

$spendCategory = 'insurance';
$spendCountry = null;
$spendType = 'insurance';
$stmt = $conn->prepare("INSERT INTO travel_spend (user_id, category, country, currency, amount_minor, source_type, source_id) VALUES (?,?,?,?,?,?,?)");
$stmt->bind_param("isssiss", $user['id'], $spendCategory, $spendCountry, $currency, $premiumMinor, $spendType, $policyUid);
$stmt->execute();
$stmt->close();

$pointsEarned = credit_revpoints_for_purchase((int) $user['id'], $premiumMinor, $currency, 'insurance_policy', $policyUid);

json_success('Policy purchased', ['policyUid' => $policyUid, 'status' => $status, 'pointsEarned' => $pointsEarned]);
