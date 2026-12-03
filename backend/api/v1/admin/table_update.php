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
$valuesInput = $input['values'] ?? null;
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
if ($pk === null) {
    json_error('Table has no primary key', 400);
}
if ($id === null) {
    json_error('Row id is required', 400);
}

// Build SET clause for single column or multiple values.
$setCols = [];
$params = [];
$types = '';
if (is_array($valuesInput) && !empty($valuesInput)) {
    foreach ($valuesInput as $col => $val) {
        if (!preg_match('/^[a-zA-Z0-9_]+$/', (string) $col)) {
            json_error('Invalid column name', 400);
        }
        if (!in_array($col, $columns, true)) {
            json_error("Unknown column: {$col}", 400);
        }
        if ($val === null) {
            $setCols[] = "`{$col}` = NULL";
        } else {
            $setCols[] = "`{$col}` = ?";
            $params[] = (string) $val;
            $types .= 's';
        }
    }
} else {
    if ($column === '' || !in_array($column, $columns, true)) {
        json_error('Column not found', 404);
    }
    if ($value === null) {
        $setCols[] = "`{$column}` = NULL";
    } else {
        $setCols[] = "`{$column}` = ?";
        $params[] = (string) $value;
        $types .= 's';
    }
}

if (empty($setCols)) {
    json_error('No columns to update', 400);
}

$sql = "UPDATE `{$table}` SET " . implode(', ', $setCols) . " WHERE `{$pk}` = ?";
$params[] = (string) $id;
$types .= 's';

$stmt = $conn->prepare($sql);
if (!$stmt) {
    json_error('Failed to prepare update', 500);
}
$stmt->bind_param($types, ...$params);
$stmt->execute();
$affected = $stmt->affected_rows;
$stmt->close();

if ($affected < 0) {
    json_error('Failed to update row', 500);
}

json_success('Row updated', ['table' => $table, 'column' => $column, 'affected' => $affected]);
