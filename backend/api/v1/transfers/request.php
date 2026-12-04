<?php
/**
 * POST /api/v1/transfers/request.php
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../config/database.php';
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/notification_functions.php';
require_once __DIR__ . '/../../../includes/wallet_functions.php';

$user = require_authenticated_user();
$input = get_json_input();

if (($user['kyc_status'] ?? '') !== 'verified') {
    json_error('KYC verification required to request money', 403, ['needsKyc' => true]);
}

$payer = sanitize_string($input['fromName'] ?? ($input['payer'] ?? ''));
$amount = validate_positive_amount($input['amount'] ?? 0);
$currency = strtoupper(sanitize_string($input['currency'] ?? 'USD'));
$note = sanitize_string($input['note'] ?? 'Payment Request');

if (!$payer || !$amount || !validate_supported_currency($currency)) {
    json_error('Valid payer, positive amount and currency required', 400);
}

$conn = get_db_connection();

// Resolve payer to a registered user (if possible) so incoming requests can be listed.
$payerId = null;
$payerNorm = ltrim(trim($payer), '@');
$payerWithAt = '@' . $payerNorm;
$stmtPayer = $conn->prepare("SELECT id FROM users WHERE revtag = ? OR revtag = ? OR email = ? OR name = ? LIMIT 1");
$stmtPayer->bind_param("ssss", $payer, $payerWithAt, $payer, $payer);
$stmtPayer->execute();
$payerRow = $stmtPayer->get_result()->fetch_assoc();
$stmtPayer->close();
if (!$payerRow) {
    json_error('Recipient not found. Check the tag, email or name.', 404, ['recipientNotFound' => true]);
}
$payerId = (int) $payerRow['id'];

$reqUid = 'req_' . time() . '_' . bin2hex(random_bytes(3));
$amountMinor = amount_to_minor($amount);

$stmt = $conn->prepare("INSERT INTO transfer_requests (request_uid, requester_id, payer_id, payer_identifier, amount_minor, currency, note, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')");
$stmt->bind_param("siisiss", $reqUid, $user['id'], $payerId, $payer, $amountMinor, $currency, $note);
$stmt->execute();
$stmt->close();

// Record a pending transaction so it appears in recent transactions
$wallet = get_wallet_by_currency((int) $user['id'], $currency);
if ($wallet) {
    $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
    $title = "Payment request to {$payer}";
    $subtitle = $note ?: 'Payment Request';
    $category = 'Request';
    $iconName = 'ArrowDownLeft';
    $type = 'credit';
    $status = 'pending';
    $symbol = get_currency_symbol($currency);
    $reference = 'REQ-' . substr($reqUid, -6);
    $stmtTx = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $stmtTx->bind_param("siissssssssis", $txUid, $user['id'], $wallet['internalId'], $title, $subtitle, $category, $iconName, $type, $status, $currency, $symbol, $amountMinor, $reference);
    $stmtTx->execute();
    $stmtTx->close();
}

$symbol = get_currency_symbol($currency);
create_notification(
    $user['id'],
    'transfer',
    'Payment Requested',
    "Requested {$symbol}" . number_format($amount, 2) . " from {$payer}. Status: Pending.",
    'ArrowDownLeft'
);

json_success('Payment request created successfully', [
    'request_uid' => $reqUid,
    'status' => 'pending',
    'amount' => $amount,
    'currency' => $currency
]);
