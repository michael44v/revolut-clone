<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$q = trim($_GET['q'] ?? ($_POST['q'] ?? ''));
if ($q === '') {
    json_error('Query required', 400);
}

$conn = get_db_connection();
$qNorm = ltrim($q, '@');
$stmt = $conn->prepare("SELECT user_uid, name, revtag, avatar_url FROM users WHERE revtag = ? OR revtag = ? OR email = ? OR name = ? LIMIT 1");
$tag1 = $q;
$tag2 = '@' . $qNorm;
$stmt->bind_param("ssss", $tag1, $tag2, $q, $q);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$row) {
    json_error('User not found', 404);
}

json_success('User found', [
    'user' => [
        'id' => $row['user_uid'],
        'name' => $row['name'],
        'revtag' => $row['revtag'],
        'avatar' => $row['avatar_url'],
    ]
]);
