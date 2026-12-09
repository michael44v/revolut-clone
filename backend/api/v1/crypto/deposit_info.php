<?php
/**
 * GET /api/v1/crypto/deposit/info
 * Fixed deposit addresses that every user sends to.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/deposit_functions.php';

$user = require_authenticated_user();

json_success('Deposit addresses', [
    'addresses' => crypto_deposit_addresses(),
]);
