<?php
/**
 * GET /api/v1/admin/mail/recipients
 * Users that have an email address, for the admin mailer dropdown.
 */
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

require_admin_user();

$conn = get_db_connection();
$stmt = $conn->prepare(
    "SELECT id, name, email FROM users WHERE email IS NOT NULL AND email <> '' ORDER BY name ASC, id ASC LIMIT 1000"
);
$stmt->execute();
$res = $stmt->get_result();

$recipients = [];
while ($row = $res->fetch_assoc()) {
    $recipients[] = [
        'id' => (int) $row['id'],
        'name' => (string) ($row['name'] ?? ''),
        'email' => (string) $row['email'],
    ];
}
$stmt->close();

json_success('Recipients retrieved', [
    'recipients' => $recipients,
    'count' => count($recipients),
]);
