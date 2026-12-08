<?php
/**
 * POST /api/v1/auth/register.php
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/security.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/wallet_functions.php';
require_once __DIR__ . '/../../../includes/crypto_functions.php';

enforce_rate_limit('register', 10, 60);

$input = get_json_input();
$name = sanitize_string($input['name'] ?? '');
$email = sanitize_email($input['email'] ?? $input['identifier'] ?? '');
$password = $input['password'] ?? '';

// Signing up with a phone number (the app's phone flow) sends `phone` instead
// of `email`. There is no SMS channel in this simulation, so the number is
// stored on the account and the email stays unset until the user adds one.
$rawPhone = trim((string) ($input['phone'] ?? ''));
$phone = $rawPhone !== '' ? normalize_phone_number($rawPhone) : '';
$hasPhoneOnly = $email === '' && $phone !== '';

if (!$name || !$password || ($email === '' && $phone === '')) {
    json_error('Name, password and either an email or a phone number are required', 400);
}

if ($email !== '' && !validate_email($email)) {
    json_error('Invalid email format', 400);
}

if ($hasPhoneOnly && !validate_phone_number($phone)) {
    json_error('Enter a valid phone number, including the country code', 400);
}

if (strlen($password) < 6) {
    json_error('Password must be at least 6 characters', 400);
}

$conn = get_db_connection();

if ($hasPhoneOnly) {
    $email = $phone . '@phone.revolut.local';
}

// Check unique email
$stmtCheck = $conn->prepare("SELECT id FROM users WHERE email = ? LIMIT 1");
$stmtCheck->bind_param("s", $email);
$stmtCheck->execute();
if ($stmtCheck->get_result()->fetch_assoc()) {
    $stmtCheck->close();
    json_error($hasPhoneOnly ? 'An account with this phone number already exists' : 'An account with this email already exists', 409);
}
$stmtCheck->close();

if ($phone !== '') {
    $phoneDigits = ltrim($phone, '+');
    $stmtPhone = $conn->prepare("SELECT id FROM users WHERE phone = ? OR phone = ? LIMIT 1");
    $stmtPhone->bind_param("ss", $phone, $phoneDigits);
    $stmtPhone->execute();
    $phoneTaken = $stmtPhone->get_result()->fetch_assoc();
    $stmtPhone->close();
    if ($phoneTaken) {
        json_error('An account with this phone number already exists', 409);
    }
}

$userUid = 'usr_' . bin2hex(random_bytes(5));
$revtag = '@' . strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $name)) . rand(10, 99);
$phoneOrNull = $phone !== '' ? $phone : null;
$hash = password_hash($password, PASSWORD_BCRYPT);

$conn->begin_transaction();
try {
    $stmt = $conn->prepare("INSERT INTO users (user_uid, name, email, phone, password_hash, revtag, kyc_status, tier, is_demo) VALUES (?, ?, ?, ?, ?, ?, 'unverified', 'Standard', 0)");
    $stmt->bind_param("ssssss", $userUid, $name, $email, $phoneOrNull, $hash, $revtag);
    $stmt->execute();
    $userId = $stmt->insert_id;
    $stmt->close();

    // Create user settings
    $stmtSet = $conn->prepare("INSERT INTO user_settings (user_id) VALUES (?)");
    $stmtSet->bind_param("i", $userId);
    $stmtSet->execute();
    $stmtSet->close();

    // Initialize wallet accounts with zero balances
    initialize_user_starter_wallets($userId);

    // Initial welcome notification
    create_notification($userId, 'security', 'Welcome to Revolut Simulation', 'Your account has been registered. All balances start at zero.', 'Shield');

    $conn->commit();

    $session = create_user_session($userId);

    $userData = [
        'id' => $userUid,
        'name' => $name,
        'email' => $hasPhoneOnly ? null : $email,
        'phone' => $phoneOrNull,
        'avatar' => null,
        'tag' => $revtag,
        'kycStatus' => 'unverified',
        'tier' => 'Standard',
        'isDemo' => false,
        'createdAt' => date('c')
    ];

    json_success('Account created successfully', [
        'user' => $userData,
        'token' => $session['access_token'],
        'refreshToken' => $session['refresh_token']
    ], 201);
} catch (Exception $e) {
    $conn->rollback();
    json_error('Failed to create account: ' . $e->getMessage(), 500);
}
