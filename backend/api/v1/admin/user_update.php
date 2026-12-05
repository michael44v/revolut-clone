<?php
/**
 * POST /api/v1/admin/user/update
 * Body: { userId, name?, email?, phone?, revtag?, tier?, kyc_status?, avatar_url?, password? }
 * Edits profile fields (and optionally resets the password) for any user.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/admin_functions.php';

$admin = require_admin_user();
$input = get_json_input();

$userId = (int) ($input['userId'] ?? $input['user_id'] ?? 0);
if ($userId <= 0) {
    json_error('userId is required', 400);
}

$fields = [];
foreach (['name', 'email', 'phone', 'revtag', 'tier', 'kyc_status', 'avatar_url', 'password'] as $field) {
    if (array_key_exists($field, $input)) {
        $fields[$field] = $input[$field];
    }
}

try {
    $result = admin_update_user((int) $admin['id'], $userId, $fields);
    json_success('User updated', $result);
} catch (Throwable $e) {
    json_error($e->getMessage(), 400);
}
