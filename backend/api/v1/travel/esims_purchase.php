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

$region = sanitize_string($input['countryRegion'] ?? '');
$plan = sanitize_string($input['planName'] ?? '');
$dataGb = (float) ($input['dataGb'] ?? 0);
$validity = (int) ($input['validityDays'] ?? 30);
$priceMinor = (int) ($input['priceMinor'] ?? 0);
$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));

$esimUid = 'es_' . bin2hex(random_bytes(8));
$code = 'ACT-' . strtoupper(bin2hex(random_bytes(4)));
$qr = 'LPA:1$mock.smdp$' . $code;
$stmt = $conn->prepare("INSERT INTO esims (esim_uid, user_id, provider, country_region, plan_name, data_gb, validity_days, price_minor, currency, activation_code, qr_payload, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
$status = 'purchased';
$provider = 'mock';
$stmt->bind_param("sisssdiissss", $esimUid, $user['id'], $provider, $region, $plan, $dataGb, $validity, $priceMinor, $currency, $code, $qr, $status);
$stmt->execute();
$stmt->close();

$spendCategory = 'esim';
$spendType = 'esim';
$stmt = $conn->prepare("INSERT INTO travel_spend (user_id, category, country, currency, amount_minor, source_type, source_id) VALUES (?,?,?,?,?,?,?)");
$stmt->bind_param("isssiss", $user['id'], $spendCategory, $region, $currency, $priceMinor, $spendType, $esimUid);
$stmt->execute();
$stmt->close();

$pointsEarned = credit_revpoints_for_purchase((int) $user['id'], $priceMinor, $currency, 'esim', $esimUid);

json_success('eSIM purchased', ['esimUid' => $esimUid, 'activationCode' => $code, 'qrPayload' => $qr, 'pointsEarned' => $pointsEarned]);
