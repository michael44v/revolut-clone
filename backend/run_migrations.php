<?php
/**
 * Runs the ordered SQL migrations in backend/database/migrations.
 *
 * Usage:
 *   https://<host>/revolut_api/backend/run_migrations.php?key=<MIGRATION_RUN_KEY>
 *   php backend/run_migrations.php   (CLI)
 *
 * Only top-level `YYYY_MM_DD_*.sql` files are run (the down/ folder is ignored).
 * Applied files are recorded in `schema_migrations`, so re-running is a no-op.
 * Duplicate-column / duplicate-index errors from older, already-applied
 * migrations are tolerated.
 *
 * Remove this file (or rotate MIGRATION_RUN_KEY) once you no longer need it.
 */

ini_set('display_errors', '0');
error_reporting(E_ALL);
set_time_limit(300);

define('MIGRATION_RUN_KEY', 'mig_5f8c2a91d4b74e60');

require_once __DIR__ . '/config/database.php';

header('Content-Type: application/json; charset=UTF-8');

$isCli = PHP_SAPI === 'cli';
$expectedKey = get_env_var('MIGRATION_RUN_KEY', MIGRATION_RUN_KEY);
$providedKey = isset($_GET['key']) ? (string) $_GET['key'] : '';

if (!$isCli && !hash_equals($expectedKey, $providedKey)) {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Forbidden']);
    exit;
}

/**
 * Split a SQL file into statements while respecting quotes/comments.
 *
 * @return string[]
 */
function split_sql_statements(string $sql): array
{
    $statements = [];
    $current = '';
    $length = strlen($sql);
    $inSingle = false;
    $inDouble = false;
    $inBacktick = false;
    $inLineComment = false;
    $inBlockComment = false;

    for ($i = 0; $i < $length; $i++) {
        $char = $sql[$i];
        $next = $i + 1 < $length ? $sql[$i + 1] : '';

        if ($inLineComment) {
            if ($char === "\n") {
                $inLineComment = false;
            }
            $current .= $char;
            continue;
        }

        if ($inBlockComment) {
            if ($char === '*' && $next === '/') {
                $inBlockComment = false;
                $current .= '*/';
                $i++;
                continue;
            }
            $current .= $char;
            continue;
        }

        if (!$inSingle && !$inDouble && !$inBacktick) {
            if ($char === '-' && $next === '-') {
                $inLineComment = true;
                $current .= '--';
                $i++;
                continue;
            }
            if ($char === '#') {
                $inLineComment = true;
                $current .= '#';
                continue;
            }
            if ($char === '/' && $next === '*') {
                $inBlockComment = true;
                $current .= '/*';
                $i++;
                continue;
            }
        }

        if ($inSingle) {
            if ($char === '\\') {
                $current .= $char . $next;
                $i++;
                continue;
            }
            if ($char === "'") {
                $inSingle = false;
            }
            $current .= $char;
            continue;
        }

        if ($inDouble) {
            if ($char === '\\') {
                $current .= $char . $next;
                $i++;
                continue;
            }
            if ($char === '"') {
                $inDouble = false;
            }
            $current .= $char;
            continue;
        }

        if ($inBacktick) {
            if ($char === '`') {
                $inBacktick = false;
            }
            $current .= $char;
            continue;
        }

        if ($char === "'") {
            $inSingle = true;
            $current .= $char;
            continue;
        }
        if ($char === '"') {
            $inDouble = true;
            $current .= $char;
            continue;
        }
        if ($char === '`') {
            $inBacktick = true;
            $current .= $char;
            continue;
        }

        if ($char === ';') {
            $statement = trim($current);
            if ($statement !== '') {
                $statements[] = $statement;
            }
            $current = '';
            continue;
        }

        $current .= $char;
    }

    $statement = trim($current);
    if ($statement !== '') {
        $statements[] = $statement;
    }

    return $statements;
}

try {
    $conn = get_db_connection();

    $conn->query(
        "CREATE TABLE IF NOT EXISTS `schema_migrations` (
            `migration` VARCHAR(255) NOT NULL PRIMARY KEY,
            `applied_at` DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    if (isset($_GET['inspect'])) {
        $existingTables = [];
        $tableResult = $conn->query('SHOW TABLES');
        while ($row = $tableResult->fetch_array()) {
            $existingTables[] = $row[0];
        }
        $tableResult->free();

        $columns = [];
        $columnResult = $conn->query(
            "SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('users', 'markets')"
        );
        while ($row = $columnResult->fetch_assoc()) {
            $columns[$row['TABLE_NAME']][] = $row['COLUMN_NAME'];
        }
        $columnResult->free();

        $wantedColumns = [
            'users' => [
                'transaction_pin_hash', 'kyc_document_url', 'kyc_document_type',
                'kyc_document_front_url', 'kyc_document_back_url', 'kyc_selfie_url',
                'is_admin', 'last_auth_at', 'status', 'suspended_reason', 'suspended_at',
            ],
            'markets' => ['last_price', 'last_price_updated_at'],
        ];

        $missingColumns = [];
        foreach ($wantedColumns as $table => $wanted) {
            $present = $columns[$table] ?? [];
            foreach ($wanted as $column) {
                if (!in_array($column, $present, true)) {
                    $missingColumns[$table][] = $column;
                }
            }
        }

        $wantedTables = [
            'crypto_holdings', 'device_tokens', 'user_2fa', 'user_pins', 'markets',
            'trading_orders', 'positions', 'trades', 'trading_fees', 'statements',
            'hotel_bookings', 'esims', 'lounge_passes', 'insurance_policies',
            'travel_spend', 'rewards', 'cashback_transactions', 'reward_redemptions',
            'support_chats', 'support_messages', 'app_config', 'crypto_deposits',
        ];
        $missingTables = array_values(array_diff($wantedTables, $existingTables));

        echo json_encode([
            'success' => true,
            'message' => 'Schema inspection',
            'data' => [
                'missing_tables' => $missingTables,
                'missing_columns' => $missingColumns,
            ],
        ], JSON_PRETTY_PRINT);
        exit;
    }

    $applied = [];
    $result = $conn->query('SELECT `migration` FROM `schema_migrations`');
    while ($row = $result->fetch_assoc()) {
        $applied[$row['migration']] = true;
    }
    $result->free();

    $files = glob(__DIR__ . '/database/migrations/*.sql') ?: [];
    sort($files, SORT_STRING);

    // Only dated up-migrations; skip the legacy consolidated file.
    $files = array_values(array_filter($files, static function (string $path): bool {
        return preg_match('/^\d{4}_\d{2}_\d{2}_.+\.sql$/', basename($path)) === 1;
    }));

    $toleratedCodes = [1050, 1060, 1061, 1091, 1826, 1827];

    $appliedNow = [];
    $alreadyApplied = [];
    $tolerated = [];
    $statementsRun = 0;

    foreach ($files as $file) {
        $name = basename($file);

        if (isset($applied[$name])) {
            $alreadyApplied[] = $name;
            continue;
        }

        $sql = file_get_contents($file);
        if ($sql === false) {
            throw new RuntimeException("Unable to read {$name}");
        }

        $statements = split_sql_statements($sql);

        foreach ($statements as $index => $statement) {
            try {
                $conn->query($statement);
                $statementsRun++;
            } catch (mysqli_sql_exception $e) {
                if (in_array((int) $e->getCode(), $toleratedCodes, true)) {
                    $tolerated[] = $name . ' #' . ($index + 1) . ': ' . $e->getMessage();
                    continue;
                }

                http_response_code(500);
                echo json_encode([
                    'success' => false,
                    'message' => 'Migration failed',
                    'data' => [
                        'migration' => $name,
                        'statement' => $index + 1,
                        'error' => $e->getMessage(),
                        'code' => $e->getCode(),
                        'applied_now' => $appliedNow,
                        'tolerated' => $tolerated,
                    ],
                ], JSON_PRETTY_PRINT);
                exit;
            }
        }

        $stmt = $conn->prepare('INSERT INTO `schema_migrations` (`migration`) VALUES (?)');
        $stmt->bind_param('s', $name);
        $stmt->execute();
        $stmt->close();

        $appliedNow[] = $name;
    }

    echo json_encode([
        'success' => true,
        'message' => 'Migrations complete',
        'data' => [
            'applied_now' => $appliedNow,
            'already_applied' => $alreadyApplied,
            'statements_run' => $statementsRun,
            'tolerated' => $tolerated,
        ],
    ], JSON_PRETTY_PRINT);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Migration runner error',
        'data' => ['error' => $e->getMessage()],
    ], JSON_PRETTY_PRINT);
}
