<?php
/**
 * One-time migration runner for the SMS OTP tables.
 *
 * You asked for this file. It runs the SQL from
 * database/migrations/2026_12_27_sms_otp.sql on the server when you
 * call it with curl:
 *
 *   curl -s -X POST https://volut.online/revolut_api/backend/run_sms_migration.php \
 *     -H "X-Migration-Key: <MIGRATION_KEY from backend/.env>"
 *
 * Safety:
 *  - Needs a header key. The key comes from MIGRATION_KEY in the server
 *    backend/.env. No key in .env means the file does nothing.
 *  - The SQL is safe to run more than once (IF NOT EXISTS, column check).
 *  - The file deletes itself after a good run. Run it once, then it is gone.
 *  - It never prints the key, passwords, or the raw SQL error text.
 */

header('Content-Type: application/json; charset=UTF-8');

function migration_fail(string $message, int $code): void
{
    http_response_code($code);
    echo json_encode(['success' => false, 'message' => $message, 'data' => null], JSON_UNESCAPED_SLASHES);
    exit;
}

require_once __DIR__ . '/config/cors.php';
require_once __DIR__ . '/config/database.php';

$expectedKey = trim((string) get_env_var('MIGRATION_KEY', ''));
if ($expectedKey === '') {
    migration_fail('Migration key is not set on the server. Add MIGRATION_KEY to backend/.env first.', 503);
}

$givenKey = trim((string) ($_SERVER['HTTP_X_MIGRATION_KEY'] ?? ''));
if ($givenKey === '' || !hash_equals($expectedKey, $givenKey)) {
    migration_fail('Wrong or missing migration key.', 401);
}

$sqlFile = __DIR__ . '/database/migrations/2026_12_27_sms_otp.sql';
if (!is_file($sqlFile) || !is_readable($sqlFile)) {
    migration_fail('Migration SQL file not found on the server.', 500);
}

$sql = file_get_contents($sqlFile);
if ($sql === false || trim($sql) === '') {
    migration_fail('Migration SQL file is empty.', 500);
}

try {
    $conn = get_db_connection();
    // Run the whole file as one block. multi_query is needed for many statements.
    if (!$conn->multi_query($sql)) {
        migration_fail('Database error while running the migration. Check the server log.', 500);
    }
    // Drain all results so the connection is clean.
    do {
        if ($result = $conn->store_result()) {
            $result->free();
        }
    } while ($conn->more_results() && $conn->next_result());

    // Check the two tables and the new column now exist.
    $checks = [];
    foreach (['sms_otp_challenges', 'sms_otp_tickets'] as $table) {
        $stmt = $conn->prepare(
            "SELECT COUNT(*) AS n FROM information_schema.tables
             WHERE table_schema = DATABASE() AND table_name = ?"
        );
        $stmt->bind_param('s', $table);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        $checks[$table] = ((int) ($row['n'] ?? 0)) > 0;
    }

    $stmt = $conn->prepare(
        "SELECT COUNT(*) AS n FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'phone_verified_at'"
    );
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    $checks['users.phone_verified_at'] = ((int) ($row['n'] ?? 0)) > 0;

    $allOk = $checks['sms_otp_challenges'] && $checks['sms_otp_tickets'] && $checks['users.phone_verified_at'];

    // One-time file: remove it after a good run so nobody can call it again.
    $deleted = false;
    if ($allOk) {
        $deleted = @unlink(__FILE__);
    }

    http_response_code($allOk ? 200 : 500);
    echo json_encode([
        'success' => $allOk,
        'message' => $allOk
            ? 'Migration done. Tables are ready. This file deleted itself.'
            : 'Migration ran but a check failed. See checks below.',
        'data' => [
            'checks' => $checks,
            'fileDeleted' => $deleted,
        ],
    ], JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    // Do not print the raw error: it can hold table or user names.
    error_log('run_sms_migration failed: ' . $e->getMessage());
    migration_fail('Database error while running the migration. Check the server log.', 500);
}
