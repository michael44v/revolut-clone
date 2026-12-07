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

$airport = strtoupper(sanitize_string($input['airport'] ?? ''));
$loungeName = sanitize_string($input['loungeName'] ?? '');
$visitDate = sanitize_string($input['visitDate'] ?? '');
$priceMinor = (int) ($input['priceMinor'] ?? 0);
$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));

$passUid = 'lp_' . bin2hex(random_bytes(8));
$code = 'PASS-' . strtoupper(bin2hex(random_bytes(3)));
$qr = 'PASS:' . $code;
$stmt = $conn->prepare("INSERT INTO lounge_passes (pass_uid, user_id, provider, airport, lounge_name, visit_date, price_minor, currency, pass_code, qr_payload, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
$status = 'purchased';
$provider = 'mock';
$stmt->bind_param("sissssissss", $passUid, $user['id'], $provider, $airport, $loungeName, $visitDate, $priceMinor, $currency, $code, $qr, $status);
$stmt->execute();
$stmt->close();

$spendCategory = 'lounge';
$spendCountry = null;
$spendType = 'lounge';
$stmt = $conn->prepare("INSERT INTO travel_spend (user_id, category, country, currency, amount_minor, source_type, source_id) VALUES (?,?,?,?,?,?,?)");
$stmt->bind_param("isssiss", $user['id'], $spendCategory, $spendCountry, $currency, $priceMinor, $spendType, $passUid);
$stmt->execute();
$stmt->close();

$pointsEarned = credit_revpoints_for_purchase((int) $user['id'], $priceMinor, $currency, 'lounge_pass', $passUid);

json_success('Lounge pass purchased', ['passUid' => $passUid, 'passCode' => $code, 'qrPayload' => $qr, 'pointsEarned' => $pointsEarned]);
