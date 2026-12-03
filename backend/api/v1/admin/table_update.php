<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$table = trim((string) ($input['table'] ?? ''));
$column = trim((string) ($input['column'] ?? ''));
$id = $input['id'] ?? null;
$value = array_key_exists('value', $input) ? $input['value'] : null;

if (!preg_match('/^[a-zA-Z0-9_]+$/', $table) || !preg_match('/^[a-zA-Z0-9_]+$/', $column)) {
    json_error('Invalid table or column name', 400);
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

// Verify column exists and get primary key.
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
if (!in_array($column, $columns, true)) {
    json_error('Column not found', 404);
}
if ($pk === null) {
    json_error('Table has no primary key', 400);
}
if ($id === null) {
    json_error('Row id is required', 400);
}

if ($value === null) {
    $stmt = $conn->prepare("UPDATE `{$table}` SET `{$column}` = NULL WHERE `{$pk}` = ?");
    if (!$stmt) json_error('Failed to prepare update', 500);
    $stmt->bind_param('s', $id);
} else {
    $stmt = $conn->prepare("UPDATE `{$table}` SET `{$column}` = ? WHERE `{$pk}` = ?");
    if (!$stmt) json_error('Failed to prepare update', 500);
    $stmt->bind_param('ss', $value, $id);
}
$stmt->execute();
$affected = $stmt->affected_rows;
$stmt->close();

if ($affected < 0) {
    json_error('Failed to update row', 500);
}

json_success('Row updated', ['table' => $table, 'column' => $column, 'affected' => $affected]);
