<?php
/**
 * GET /api/v1/contacts.php?limit=8
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/contact_functions.php';

$user = require_authenticated_user();
$limit = min(max((int) ($_GET['limit'] ?? 8), 1), 20);

$data = get_recent_contacts((int) $user['id'], $limit);

json_success('Recent contacts retrieved', $data);
