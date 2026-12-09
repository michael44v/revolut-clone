<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/support_catalog.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$details = support_contact_details($conn);
json_success('Support contacts', [
    'phone' => $details['phone'],
    'whatsapp' => $details['whatsapp'],
]);
