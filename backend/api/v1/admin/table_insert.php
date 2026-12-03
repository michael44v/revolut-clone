<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/response.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$table = trim((string) ($input['table'] ?? ''));
$data = $input['data'] ?? null;

if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
    json_error('Invalid table name', 400);
}
if (!is_array($data) || empty($data)) {
    json_error('data object is required', 400);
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

// Validate columns.
$columns = [];
$cRes = $conn->query("SHOW COLUMNS FROM `{$table}`");
if ($cRes) {
    while ($c = $cRes->fetch_assoc()) {
        $columns[] = $c['Field'];
    }
    $cRes->free();
}

$cols = [];
$values = [];
$placeholders = [];
$params = [];
$types = '';
foreach ($data as $col => $val) {
    if (!preg_match('/^[a-zA-Z0-9_]+$/', (string) $col)) {
        json_error('Invalid column name', 400);
    }
    if (!in_array($col, $columns, true)) {
        json_error("Unknown column: {$col}", 400);
    }
    $cols[] = "`{$col}`";
    if ($val === null) {
        $placeholders[] = 'NULL';
    } else {
        $placeholders[] = '?';
        $params[] = (string) $val;
        $types .= 's';
    }
    $values[] = $val;
}

if (empty($cols)) {
    json_error('No columns provided', 400);
}

$sql = "INSERT INTO `{$table}` (" . implode(',', $cols) . ") VALUES (" . implode(',', $placeholders) . ")";
$stmt = $conn->prepare($sql);
if (!$stmt) {
    json_error('Failed to prepare insert', 500);
}
if (!empty($params)) {
    $stmt->bind_param($types, ...$params);
}
$stmt->execute();
$affected = $stmt->affected_rows;
$insertId = $conn->insert_id;
$stmt->close();

if ($affected < 0) {
    json_error('Failed to insert row', 500);
}

json_success('Row inserted', ['table' => $table, 'insertedId' => $insertId, 'affected' => $affected]);
