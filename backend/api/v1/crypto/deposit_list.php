<?php
/**
 * GET /api/v1/crypto/deposit/list
 * The signed-in user's deposit requests, newest first.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/deposit_functions.php';

$user = require_authenticated_user();

json_success('Deposit requests', [
    'deposits' => crypto_deposit_list_for_user((int) $user['id']),
]);
