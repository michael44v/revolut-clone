<?php
/**
 * GET /api/v1/crypto.php
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/crypto_functions.php';

$user = require_authenticated_user();

$data = get_user_crypto((int) $user['id']);

json_success('Crypto holdings retrieved', $data);
