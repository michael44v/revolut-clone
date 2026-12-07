<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/rewards_functions.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();
$points = (int) ($input['points'] ?? 0);
if ($points <= 0) json_error('Points must be positive', 400);

// 100 points = USD 1.00, so the payout in cents equals the points redeemed.
$cashMinor = $points;
$currency = 'USD';

$conn->begin_transaction();
try {
    $stmt = $conn->prepare("SELECT points_balance, cashback_currency FROM rewards WHERE user_id = ? LIMIT 1 FOR UPDATE");
    $stmt->bind_param("i", $user['id']);
    $stmt->execute();
    $rw = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$rw || (int)$rw['points_balance'] < $points) throw new Exception('Insufficient points');

    $stmt = $conn->prepare("UPDATE rewards SET points_balance = points_balance - ? WHERE user_id = ?");
    $stmt->bind_param("ii", $points, $user['id']);
    $stmt->execute();
    $stmt->close();

    // Payout lands in the user's USD currency account.
    $wallet = get_wallet_by_currency((int) $user['id'], $currency);
    if (!$wallet) {
        throw new Exception('USD account not found. Open a USD account to redeem points.');
    }

    $stmt = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE id = ?");
    $stmt->bind_param("ii", $cashMinor, $wallet['internalId']);
    $stmt->execute();
    $stmt->close();

    $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
    $title = 'RevPoints redeemed';
    $subtitle = number_format($points, 0) . ' points → ' . $currency . ' ' . number_format($cashMinor / 100, 2);
    $category = 'Rewards';
    $iconName = 'Gift';
    $type = 'credit';
    $status = 'completed';
    $symbol = '$';
    $reference = 'RDM-' . strtoupper(bin2hex(random_bytes(3)));

    $stmt = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $stmt->bind_param("siissssssssis", $txUid, $user['id'], $wallet['internalId'], $title, $subtitle, $category, $iconName, $type, $status, $currency, $symbol, $cashMinor, $reference);
    $stmt->execute();
    $txId = $stmt->insert_id;
    $stmt->close();

    $desc = 'RevPoints redemption credit: USD ' . number_format($cashMinor / 100, 2);
    $stmt = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, ?, 'credit', ?, ?, ?)");
    $stmt->bind_param("iiiss", $txId, $wallet['internalId'], $cashMinor, $currency, $desc);
    $stmt->execute();
    $stmt->close();

    $redUid = 'rdm_' . bin2hex(random_bytes(8));
    $stmt = $conn->prepare("INSERT INTO reward_redemptions (redemption_uid, user_id, points_used, cashback_minor, currency, status) VALUES (?,?,?,?,?,?)");
    $stmt->bind_param("siisss", $redUid, $user['id'], $points, $cashMinor, $currency, $status);
    $stmt->execute();
    $stmt->close();

    $conn->commit();

    json_success('Points redeemed to your ' . $currency . ' account', [
        'redemptionUid' => $redUid,
        'cashbackMinor' => $cashMinor,
        'amount' => $cashMinor / 100,
        'currency' => $currency,
        'pointsRedeemed' => $points,
        'wallet' => get_wallet_by_currency((int) $user['id'], $currency),
        'transactionUid' => $txUid,
    ]);
} catch (Exception $e) {
    $conn->rollback();
    json_error($e->getMessage(), 400);
}
