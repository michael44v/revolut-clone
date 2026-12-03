<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$table = trim((string) ($input['table'] ?? ''));
$id = $input['id'] ?? null;

if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
    json_error('Invalid table name', 400);
}
if ($id === null) {
    json_error('Row id is required', 400);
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

// Get primary key.
$pk = null;
$cRes = $conn->query("SHOW COLUMNS FROM `{$table}`");
if ($cRes) {
    while ($c = $cRes->fetch_assoc()) {
        if ($c['Key'] === 'PRI' && $pk === null) {
            $pk = $c['Field'];
        }
    }
    $cRes->free();
}
if ($pk === null) {
    json_error('Table has no primary key', 400);
}

$stmt = $conn->prepare("DELETE FROM `{$table}` WHERE `{$pk}` = ?");
if (!$stmt) {
    json_error('Failed to prepare delete', 500);
}
$stmt->bind_param('s', $id);
$stmt->execute();
$affected = $stmt->affected_rows;
$stmt->close();

if ($affected < 0) {
    json_error('Failed to delete row', 500);
}

json_success('Row deleted', ['table' => $table, 'affected' => $affected]);
