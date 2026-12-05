<?php
/**
 * Account status (suspend / reactivate) helpers.
 *
 * The `status` columns are added lazily: if a deployment has not run the
 * migration yet, the first query that needs them creates them, so suspension
 * works without a manual SQL step.
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/notification_functions.php';

function ensure_user_status_columns(mysqli $conn): void {
    $res = $conn->query("SHOW COLUMNS FROM `users` LIKE 'status'");
    if ($res) {
        $has = $res->num_rows > 0;
        $res->free();
        if ($has) {
            return;
        }
    }

    $conn->query("ALTER TABLE `users` ADD COLUMN `status` ENUM('active','suspended') NOT NULL DEFAULT 'active'");
    $conn->query("ALTER TABLE `users` ADD COLUMN `suspended_reason` VARCHAR(255) DEFAULT NULL");
    $conn->query("ALTER TABLE `users` ADD COLUMN `suspended_at` DATETIME DEFAULT NULL");
}

/**
 * True when an admin has suspended the account. Returns false (active) if the
 * column does not exist yet, after creating it.
 */
function user_is_suspended(mysqli $conn, int $userId): bool {
    $sql = "SELECT `status` FROM `users` WHERE id = ? LIMIT 1";

    try {
        $stmt = $conn->prepare($sql);
        if (!$stmt) {
            return false;
        }
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();
    } catch (Throwable $e) {
        ensure_user_status_columns($conn);
        $stmt = $conn->prepare($sql);
        if (!$stmt) {
            return false;
        }
        $stmt->bind_param('i', $userId);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();
    }

    return ($row['status'] ?? 'active') === 'suspended';
}

function set_user_status(int $adminId, int $userId, string $status, string $reason = ''): array {
    $status = strtolower(trim($status));
    if (!in_array($status, ['active', 'suspended'], true)) {
        throw new Exception('Status must be active or suspended');
    }

    $conn = get_db_connection();
    ensure_user_status_columns($conn);

    $stmtUser = $conn->prepare("SELECT id, name, is_admin, status FROM users WHERE id = ? LIMIT 1");
    $stmtUser->bind_param('i', $userId);
    $stmtUser->execute();
    $target = $stmtUser->get_result()->fetch_assoc();
    $stmtUser->close();

    if (!$target) {
        throw new Exception('User not found');
    }
    if ($status === 'suspended' && (int) $target['id'] === $adminId) {
        throw new Exception('You cannot suspend your own admin account');
    }

    $reason = trim($reason);
    $suspendedAt = $status === 'suspended' ? date('Y-m-d H:i:s') : null;
    $reasonValue = $status === 'suspended' ? ($reason !== '' ? $reason : 'Suspended by admin') : null;

    $conn->begin_transaction();
    try {
        $stmt = $conn->prepare("UPDATE users SET status = ?, suspended_reason = ?, suspended_at = ? WHERE id = ?");
        $stmt->bind_param('sssi', $status, $reasonValue, $suspendedAt, $userId);
        $stmt->execute();
        $stmt->close();

        if ($status === 'suspended') {
            // Kill existing sessions so the device is signed out immediately.
            $stmtSessions = $conn->prepare("UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?");
            $stmtSessions->bind_param('i', $userId);
            $stmtSessions->execute();
            $stmtSessions->close();
        }

        $conn->commit();
    } catch (Throwable $e) {
        $conn->rollback();
        throw $e;
    }

    // The status change is already committed; a notification problem must not
    // turn a successful suspension into an error response.
    try {
        create_notification(
            $userId,
            'account',
            $status === 'suspended' ? 'Account Suspended' : 'Account Reactivated',
            $status === 'suspended'
                ? 'Your account has been suspended. ' . ($reason !== '' ? $reason : 'Contact support for details.')
                : 'Your account is active again. Welcome back!',
            $status === 'suspended' ? 'ShieldAlert' : 'ShieldCheck'
        );
    } catch (Throwable $e) {
        // Ignore: the account status is what matters.
    }

    return ['userId' => $userId, 'status' => $status, 'reason' => $reasonValue];
}
