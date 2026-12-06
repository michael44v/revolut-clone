<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$region = sanitize_string($input['region'] ?? ($input['country'] ?? ''));

$mock = [
  ['plan_id'=>'e1','country_region'=>'Europe','plan_name'=>'Europe 5GB','data_gb'=>5,'validity_days'=>30,'price_minor'=>1200,'currency'=>'USD'],
  ['plan_id'=>'e2','country_region'=>'USA','plan_name'=>'USA 10GB','data_gb'=>10,'validity_days'=>30,'price_minor'=>1800,'currency'=>'USD'],
  ['plan_id'=>'e3','country_region'=>'Global','plan_name'=>'Global 3GB','data_gb'=>3,'validity_days'=>15,'price_minor'=>900,'currency'=>'USD'],
];
$results = [];
foreach ($mock as $e) {
  if ($region === '' || stripos($e['country_region'], $region) !== false) $results[] = $e;
}
json_success('eSIM plans', ['plans' => $results]);
EOF
cat > backend/api/v1/travel/esims_purchase.php <<'EOF'
<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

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
$stmt->bind_param("sisssdiissss", $esimUid, $user['id'], 'mock', $region, $plan, $dataGb, $validity, $priceMinor, $currency, $code, $qr, $status);
$stmt->execute();
$stmt->close();

json_success('eSIM purchased', ['esimUid' => $esimUid, 'activationCode' => $code, 'qrPayload' => $qr]);
EOF
cat > backend/api/v1/travel/esims_list.php <<'EOF'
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
EOF
echo done