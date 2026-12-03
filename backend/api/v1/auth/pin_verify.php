<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/pin_functions.php';

$user = require_authenticated_user();
$input = get_json_input();
$pin = trim($input['pin'] ?? '');
if ($pin === '') {
    json_error('PIN required', 400);
}
if (!user_has_pin((int) $user['id'])) {
    json_error('No PIN set', 400, ['needsPinSetup' => true]);
}
$ok = verify_user_pin((int) $user['id'], $pin);
if (!$ok) {
    json_error('Invalid PIN', 401);
}
json_success('PIN verified', ['verified' => true]);
