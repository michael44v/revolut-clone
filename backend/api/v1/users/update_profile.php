<?php
/**
 * POST /api/v1/users/update_profile.php
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/auth.php';

$user = require_authenticated_user();
$input = get_json_input();
$conn = get_db_connection();

if (isset($input['name'])) {
    $name = sanitize_string($input['name']);
    if ($name) {
        $stmt = $conn->prepare("UPDATE users SET name = ? WHERE id = ?");
        $stmt->bind_param("si", $name, $user['id']);
        $stmt->execute();
        $stmt->close();
    }
}

$savedPhone = $user['phone'] ?? null;
if (array_key_exists('phone', $input)) {
    $rawPhone = trim((string) $input['phone']);

    if ($rawPhone === '') {
        // Removing the number is allowed; login falls back to email.
        $stmt = $conn->prepare("UPDATE users SET phone = NULL WHERE id = ?");
        $stmt->bind_param("i", $user['id']);
        $stmt->execute();
        $stmt->close();
        $savedPhone = null;
    } else {
        $phone = normalize_phone_number($rawPhone);
        if (!validate_phone_number($phone)) {
            json_error('Enter a valid phone number, including the country code', 400);
        }

        $stmt = $conn->prepare("SELECT id FROM users WHERE phone = ? AND id <> ? LIMIT 1");
        $stmt->bind_param("si", $phone, $user['id']);
        $stmt->execute();
        $existing = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if ($existing) {
            json_error('That phone number is already linked to another account', 409);
        }

        $stmt = $conn->prepare("UPDATE users SET phone = ? WHERE id = ?");
        $stmt->bind_param("si", $phone, $user['id']);
        $stmt->execute();
        $stmt->close();
        $savedPhone = $phone;
    }
}

if (isset($input['themeMode'])) {
    $mode = in_array($input['themeMode'], ['light', 'dark', 'system'], true) ? $input['themeMode'] : 'system';
    $stmt = $conn->prepare("UPDATE user_settings SET theme_mode = ? WHERE user_id = ?");
    $stmt->bind_param("si", $mode, $user['id']);
    $stmt->execute();
    $stmt->close();
}

if (isset($input['biometricsEnabled'])) {
    $bio = (int) (bool) $input['biometricsEnabled'];
    $stmt = $conn->prepare("UPDATE user_settings SET biometrics_enabled = ? WHERE user_id = ?");
    $stmt->bind_param("ii", $bio, $user['id']);
    $stmt->execute();
    $stmt->close();
}

json_success('Profile updated successfully', [
    'phone' => $savedPhone,
]);
