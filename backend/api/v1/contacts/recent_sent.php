<?php
/**
 * GET /api/v1/contacts/recent_sent?limit=3
 *
 * Tags the current user most recently sent money or crypto to, newest first.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/contact_functions.php';

$user = require_authenticated_user();

$limit = isset($_GET['limit']) ? (int) $_GET['limit'] : 3;
$limit = max(1, min(10, $limit));

$data = get_recent_sent_contacts((int) $user['id'], $limit);

json_success('Recent recipients retrieved', $data);
