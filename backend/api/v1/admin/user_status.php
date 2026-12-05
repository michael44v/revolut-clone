<?php
/**
 * POST /api/v1/admin/user/status
 * Body: { userId, status: "active"|"suspended", reason? }
 * Suspends or reactivates an account and revokes its sessions on suspend.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/user_status.php';

$admin = require_admin_user();
$input = get_json_input();

$userId = (int) ($input['userId'] ?? $input['user_id'] ?? 0);
$status = strtolower(trim((string) ($input['status'] ?? '')));
$reason = (string) ($input['reason'] ?? '');

if ($userId <= 0) {
    json_error('userId is required', 400);
}
if (!in_array($status, ['active', 'suspended'], true)) {
    json_error('status must be active or suspended', 400);
}

try {
    $result = set_user_status((int) $admin['id'], $userId, $status, $reason);
    json_success($status === 'suspended' ? 'Account suspended' : 'Account reactivated', $result);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}
