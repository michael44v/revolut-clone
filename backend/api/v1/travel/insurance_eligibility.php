<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
// Eligible plans: Premium, Metal Premium (tier check server-side)
$eligible = in_array($user['tier'] ?? '', ['Premium','Metal Premium','Metal'], true);
json_success('Eligibility checked', ['eligible' => $eligible, 'tier' => $user['tier'] ?? 'Standard', 'upgradeRequired' => !$eligible]);
