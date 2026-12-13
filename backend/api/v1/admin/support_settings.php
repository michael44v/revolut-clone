<?php
/**
 * GET|POST /api/v1/admin/support/settings
 *
 * Reads and writes the support phone / WhatsApp number in `app_config`.
 * The app Support screen and the Cardholder Agreement both read these
 * values through `support_contact_details()`, so a change here is live
 * in the app on its next fetch.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/support_catalog.php';

$user = require_admin_user();
$conn = get_db_connection();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method !== 'POST') {
    $details = support_contact_details($conn);
    json_success('Support settings retrieved', $details);
}

$input = get_json_input();

// The two numbers are shown in the app, so only accept dialable-looking
// values: an optional leading +, then digits, spaces, dashes and brackets.
// An empty value reverts that channel to the built-in default.
function admin_support_contact_clean($value): ?string
{
    $value = trim((string) ($value ?? ''));
    if ($value === '') {
        return '';
    }
    if (strlen($value) > 32 || !preg_match('/^\+?[\d][\d\s()\-]*$/', $value)) {
        return null;
    }
    $digits = preg_replace('/\D+/', '', $value);
    if (strlen($digits) < 5 || strlen($digits) > 15) {
        return null;
    }
    return $value;
}

$updates = [];
foreach (['phone' => 'SUPPORT_PHONE_NUMBER', 'whatsapp' => 'SUPPORT_WHATSAPP_NUMBER'] as $field => $key) {
    if (!array_key_exists($field, $input)) {
        continue;
    }
    $clean = admin_support_contact_clean($input[$field]);
    if ($clean === null) {
        json_error('Enter a valid phone number (digits, "+", spaces, dashes or brackets only).', 400);
    }
    $updates[$key] = $clean;
}

if (!$updates) {
    json_error('Nothing to save: send phone and/or whatsapp.', 400);
}

$stmt = $conn->prepare(
    "INSERT INTO app_config (config_key, config_value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE config_value = VALUES(config_value)"
);
if (!$stmt) {
    json_error('Failed to save support settings', 500);
}

foreach ($updates as $key => $value) {
    $stmt->bind_param('ss', $key, $value);
    $stmt->execute();
}
$stmt->close();

$details = support_contact_details($conn);
json_success('Support settings saved', $details);
