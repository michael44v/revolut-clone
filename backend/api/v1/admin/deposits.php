<?php
/**
 * GET /api/v1/admin/deposits?status=pending
 * Crypto deposit requests for the admin panel.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/deposit_functions.php';

require_admin_user();

$status = isset($_GET['status']) ? (string) $_GET['status'] : '';
$deposits = admin_crypto_deposits($status);

json_success('Deposit requests retrieved', [
    'deposits' => $deposits,
    'count' => count($deposits),
]);
