<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$input = get_json_input();
$airport = strtoupper(sanitize_string($input['airport'] ?? ''));

$mock = [
  ['lounge_id'=>'l1','airport'=>'LHR','lounge_name'=>'Heathrow Lounge','price_minor'=>4500,'currency'=>'USD'],
  ['lounge_id'=>'l2','airport'=>'JFK','lounge_name'=>'JFK Terminal 4 Lounge','price_minor'=>5000,'currency'=>'USD'],
  ['lounge_id'=>'l3','airport'=>'DXB','lounge_name'=>'Dubai Marhaba Lounge','price_minor'=>4000,'currency'=>'USD'],
];
$results = [];
foreach ($mock as $l) {
  if ($airport === '' || $l['airport'] === $airport) $results[] = $l;
}
json_success('Lounges found', ['lounges' => $results]);
EOF
cat > backend/api/v1/travel/lounges_purchase.php <<'EOF'
<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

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
$stmt->bind_param("sissssissss", $passUid, $user['id'], 'mock', $airport, $loungeName, $visitDate, $priceMinor, $currency, $code, $qr, $status);
$stmt->execute();
$stmt->close();

json_success('Lounge pass purchased', ['passUid' => $passUid, 'passCode' => $code, 'qrPayload' => $qr]);
EOF
cat > backend/api/v1/travel/lounges_list.php <<'EOF'
<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$stmt = $conn->prepare("SELECT pass_uid, airport, lounge_name, visit_date, price_minor, currency, pass_code, qr_payload, status, purchased_at FROM lounge_passes WHERE user_id = ? ORDER BY purchased_at DESC");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) $rows[] = $r;
$stmt->close();
json_success('Lounge passes retrieved', ['passes' => $rows]);
EOF
echo done