<?php
require_once __DIR__ . '/../../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../../includes/auth.php';
require_once __DIR__ . '/../../../../includes/response.php';
require_once __DIR__ . '/../../../../includes/transfer_approval_functions.php';

$admin = require_admin_user();
$input = get_json_input();
$transferRef = (string) ($input['transferId'] ?? $input['transfer_uid'] ?? '');
$decision = (string) ($input['decision'] ?? '');
try {
    $result = admin_decide_pending_transfer((int) $admin['id'], $transferRef, $decision);
    json_success('Transfer ' . $result['status'], $result);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}
