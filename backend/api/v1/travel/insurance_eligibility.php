<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
// Travel insurance is available to every account.
json_success('Eligibility checked', ['eligible' => true, 'tier' => $user['tier'] ?? 'Standard', 'upgradeRequired' => false]);
