<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
// Eligible plans: Premium, Metal Premium (tier check server-side)
$eligible = in_array($user['tier'] ?? '', ['Premium','Metal Premium','Metal'], true);
json_success('Eligibility checked', ['eligible' => $eligible, 'tier' => $user['tier'] ?? 'Standard', 'upgradeRequired' => !$eligible]);
EOF
cat > backend/api/v1/travel/insurance_purchase.php <<'EOF'
<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$eligible = in_array($user['tier'] ?? '', ['Premium','Metal Premium','Metal'], true);
if (!$eligible) json_error('Upgrade required for travel insurance', 403, ['upgradeRequired' => true]);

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
$stmt->bind_param("sisssiisss", $policyUid, $user['id'], 'mock', $plan, $coverage, $premiumMinor, $currency, $start, $end, $status);
$stmt->execute();
$stmt->close();

json_success('Policy purchased', ['policyUid' => $policyUid, 'status' => $status]);
EOF
cat > backend/api/v1/travel/insurance_list.php <<'EOF'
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
json_success('Policies retrieved', ['policies' => $rows]);
EOF
cat > backend/api/v1/travel/travel_spend.php <<'EOF'
<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$conn = get_db_connection();

// Summary by category
$stmt = $conn->prepare("SELECT category, country, currency, SUM(amount_minor) AS total_minor, COUNT(*) AS cnt FROM travel_spend WHERE user_id = ? GROUP BY category, country, currency ORDER BY total_minor DESC");
$stmt->bind_param("i", $user['id']);
$stmt->execute();
$res = $stmt->get_result();
$rows = [];
while ($r = $res->fetch_assoc()) $rows[] = $r;
$stmt->close();

json_success('Travel spend summary', ['summary' => $rows]);
EOF
echo done