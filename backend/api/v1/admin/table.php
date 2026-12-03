<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_authenticated_user();
$conn = get_db_connection();

$table = trim((string) ($_GET['name'] ?? ''));
$limit = (int) ($_GET['limit'] ?? 50);
$offset = (int) ($_GET['offset'] ?? 0);
if ($limit < 1 || $limit > 200) $limit = 50;
if ($offset < 0) $offset = 0;

if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
    json_error('Invalid table name', 400);
}

// Verify table exists.
$exists = false;
$res = $conn->query("SHOW TABLES");
if ($res) {
    while ($row = $res->fetch_row()) {
        if ($row[0] === $table) { $exists = true; break; }
    }
    $res->free();
}
if (!$exists) {
    json_error('Table not found', 404);
}

// Columns
$columns = [];
$pk = null;
$cRes = $conn->query("SHOW COLUMNS FROM `{$table}`");
if ($cRes) {
    while ($c = $cRes->fetch_assoc()) {
        $columns[] = $c['Field'];
        if ($c['Key'] === 'PRI' && $pk === null) {
            $pk = $c['Field'];
        }
    }
    $cRes->free();
}

// Total count
$total = 0;
$countRes = $conn->query("SELECT COUNT(*) AS c FROM `{$table}`");
if ($countRes) {
    $total = (int) ($countRes->fetch_assoc()['c'] ?? 0);
    $countRes->free();
}

// Rows
$rows = [];
$sql = "SELECT * FROM `{$table}` ORDER BY 1 DESC LIMIT {$limit} OFFSET {$offset}";
$rRes = $conn->query($sql);
if ($rRes) {
    while ($r = $rRes->fetch_assoc()) {
        $rows[] = $r;
    }
    $rRes->free();
}

json_success('Table data retrieved', [
    'table' => $table,
    'columns' => $columns,
    'primaryKey' => $pk,
    'rows' => $rows,
    'total' => $total,
    'limit' => $limit,
    'offset' => $offset,
]);
