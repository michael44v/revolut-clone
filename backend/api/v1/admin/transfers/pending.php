<?php
require_once __DIR__ . '/../../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../../includes/auth.php';
require_once __DIR__ . '/../../../../includes/response.php';
require_once __DIR__ . '/../../../../includes/transfer_approval_functions.php';

$admin = require_admin_user();
$rows = admin_list_pending_transfers();
json_success('Pending transfers', ['transfers' => $rows]);
