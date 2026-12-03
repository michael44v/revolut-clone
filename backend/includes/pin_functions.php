<?php
require_once __DIR__ . '/../config/database.php';

function user_has_pin(int $userId): bool {
    $conn = get_db_connection();
    // Prefer user_pins table, fall back to users.transaction_pin_hash
    $stmt = $conn->prepare("SELECT pin_hash FROM user_pins WHERE user_id = ? LIMIT 1");
    if ($stmt) {
        $stmt->bind_param("i", $userId);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if ($row && !empty($row['pin_hash'])) return true;
    }
    $stmt2 = $conn->prepare("SELECT transaction_pin_hash FROM users WHERE id = ? LIMIT 1");
    if ($stmt2) {
        $stmt2->bind_param("i", $userId);
        $stmt2->execute();
        $row2 = $stmt2->get_result()->fetch_assoc();
        $stmt2->close();
        return !empty($row2['transaction_pin_hash'] ?? null);
    }
    return false;
}

function set_user_pin(int $userId, string $pin): bool {
    $hash = password_hash($pin, PASSWORD_DEFAULT);
    $conn = get_db_connection();
    // Upsert into user_pins
    $stmt = $conn->prepare("INSERT INTO user_pins (user_id, pin_hash) VALUES (?, ?) ON DUPLICATE KEY UPDATE pin_hash = VALUES(pin_hash), updated_at = NOW()");
    if ($stmt) {
        $stmt->bind_param("is", $userId, $hash);
        $stmt->execute();
        $stmt->close();
    }
    // Also store on users table if column exists
    $stmt2 = $conn->prepare("UPDATE users SET transaction_pin_hash = ? WHERE id = ?");
    if ($stmt2) {
        $stmt2->bind_param("si", $hash, $userId);
        $stmt2->execute();
        $stmt2->close();
    }
    return true;
}

function verify_user_pin(int $userId, string $pin): bool {
    $conn = get_db_connection();
    $hash = null;
    $stmt = $conn->prepare("SELECT pin_hash FROM user_pins WHERE user_id = ? LIMIT 1");
    if ($stmt) {
        $stmt->bind_param("i", $userId);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        $hash = $row['pin_hash'] ?? null;
    }
    if (!$hash) {
        $stmt2 = $conn->prepare("SELECT transaction_pin_hash FROM users WHERE id = ? LIMIT 1");
        if ($stmt2) {
            $stmt2->bind_param("i", $userId);
            $stmt2->execute();
            $row2 = $stmt2->get_result()->fetch_assoc();
            $stmt2->close();
            $hash = $row2['transaction_pin_hash'] ?? null;
        }
    }
    if (!$hash) return false;
    return password_verify($pin, $hash);
}
