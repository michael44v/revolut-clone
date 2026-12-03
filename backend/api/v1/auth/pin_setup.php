<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/pin_functions.php';

$user = require_authenticated_user();
$input = get_json_input();
$pin = trim($input['pin'] ?? '');
if (!preg_match('/^\\d{4,6}$/', $pin)) {
    json_error('PIN must be 4-6 digits', 400);
}
set_user_pin((int) $user['id'], $pin);
json_success('PIN set successfully', ['hasPin' => true]);
