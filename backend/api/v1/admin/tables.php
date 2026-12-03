<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$res = $conn->query("SHOW TABLES");
$tables = [];
if ($res) {
    while ($row = $res->fetch_row()) {
        $tables[] = $row[0];
    }
    $res->free();
}

json_success('Tables retrieved', ['tables' => $tables, 'count' => count($tables)]);
