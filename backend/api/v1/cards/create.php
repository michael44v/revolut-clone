<?php
/**
 * POST /api/v1/cards/create.php
 *
 * Creates a new virtual card for the authenticated user. Requires verified KYC
 * and a positive balance in at least one active wallet.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/functions.php';

$user = require_authenticated_user();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_error('Method not allowed', 405);
}

if (($user['kyc_status'] ?? 'unverified') !== 'verified') {
    json_error('KYC verification required to create a virtual card', 403, ['needsKyc' => true]);
}

$conn = get_db_connection();
$userId = (int) $user['id'];

// No money in the account: a card cannot be created. Any active wallet
// (any currency) with a positive balance counts, so a negative balance
// in one currency cannot mask money held in another.
$balanceStmt = $conn->prepare(
    "SELECT 1 FROM wallets WHERE user_id = ? AND status = 'active' AND balance_minor > 0 LIMIT 1"
);
$balanceStmt->bind_param('i', $userId);
$balanceStmt->execute();
$hasFunds = $balanceStmt->get_result()->fetch_assoc() !== null;
$balanceStmt->close();

if (!$hasFunds) {
    json_error('Add money to your account before creating a card', 400, ['needsFunds' => true]);
}

$cardUid = 'crd_' . bin2hex(random_bytes(5));
$cardNumber = '4' . str_pad((string) random_int(0, 999999999999999), 15, '0', STR_PAD_LEFT);
$cardNumberMasked = '•••• •••• •••• ' . substr($cardNumber, -4);
$cvv = str_pad((string) random_int(0, 999), 3, '0', STR_PAD_LEFT);
$expiry = date('m/y', strtotime('+3 years'));
$cardholderName = strtoupper(trim((string) ($user['name'] ?? ''))) ?: 'CARDHOLDER';
$type = 'Virtual';
$brand = 'Visa';
$monthlyLimitMinor = 500000;
$currentSpendMinor = 0;

// Rotate the card gradient so multiple cards stay visually distinct.
$palette = [
    ['#1F232F', '#0B0C10', '#635BFF'],
    ['#0F2C4C', '#071A2E', '#38BDF8'],
    ['#2B1240', '#150722', '#A855F7'],
    ['#0E2C22', '#05170F', '#10B981'],
    ['#3A1B1B', '#1C0B0B', '#F97316'],
];
$existingCount = count(get_user_cards($userId));
$theme = $palette[$existingCount % count($palette)];
$gradientStart = $theme[0];
$gradientEnd = $theme[1];
$accentColor = $theme[2];

$stmt = $conn->prepare(
    "INSERT INTO cards
        (card_uid, user_id, type, brand, card_number_masked, card_number_encrypted, expiry, cvv,
         cardholder_name, gradient_start, gradient_end, accent_color, monthly_limit_minor, current_spend_minor)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
);
$stmt->bind_param(
    'sissssssssssii',
    $cardUid,
    $userId,
    $type,
    $brand,
    $cardNumberMasked,
    $cardNumber,
    $expiry,
    $cvv,
    $cardholderName,
    $gradientStart,
    $gradientEnd,
    $accentColor,
    $monthlyLimitMinor,
    $currentSpendMinor
);
$created = $stmt->execute();
$stmt->close();

if (!$created) {
    json_error('Failed to create the virtual card', 500);
}

create_notification(
    $userId,
    'card',
    'Virtual Card Created',
    "A new Virtual {$brand} card ending {$cardNumberMasked} is ready to use.",
    'CreditCard'
);

json_success('Virtual card created', [
    'id' => $cardUid,
    'type' => $type,
    'brand' => $brand,
    'cardNumberMasked' => $cardNumberMasked,
    'fullCardNumber' => chunk_split($cardNumber, 4, ' '),
    'expiry' => $expiry,
    'cvv' => $cvv,
    'cardholderName' => $cardholderName,
    'isFrozen' => false,
    'colorGradient' => [$gradientStart, $gradientEnd],
    'accentColor' => $accentColor,
    'monthlyLimit' => minor_to_amount($monthlyLimitMinor),
    'currentSpend' => minor_to_amount($currentSpendMinor),
    'contactlessEnabled' => true,
    'onlinePaymentsEnabled' => true,
], 201);
