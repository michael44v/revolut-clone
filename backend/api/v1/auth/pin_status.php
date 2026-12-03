<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/pin_functions.php';

$user = require_authenticated_user();
$has = user_has_pin((int) $user['id']);
json_success('PIN status', ['hasPin' => $has]);
