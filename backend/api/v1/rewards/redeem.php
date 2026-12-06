<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();
require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();
$points = (int) ($input['points'] ?? 0);
if ($points <= 0) json_error('Points must be positive', 400);

$conn->begin_transaction();
try {
    $stmt = $conn->prepare("SELECT points_balance, cashback_balance_minor, cashback_currency FROM rewards WHERE user_id = ? LIMIT 1 FOR UPDATE");
    $stmt->bind_param("i", $user['id']);
    $stmt->execute();
    $rw = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$rw || (int)$rw['points_balance'] < $points) throw new Exception('Insufficient points');

    $cashMinor = (int) round($points / 100);
    $stmt = $conn->prepare("UPDATE rewards SET points_balance = points_balance - ?, cashback_balance_minor = cashback_balance_minor + ? WHERE user_id = ?");
    $stmt->bind_param("iii", $points, $cashMinor, $user['id']);
    $stmt->execute();
    $stmt->close();

    $redUid = 'rdm_' . bin2hex(random_bytes(8));
    $stmt = $conn->prepare("INSERT INTO reward_redemptions (redemption_uid, user_id, points_used, cashback_minor, currency, status) VALUES (?,?,?,?,?,?)");
    $status = 'completed';
    $stmt->bind_param("siisss", $redUid, $user['id'], $points, $cashMinor, $rw['cashback_currency'], $status);
    $stmt->execute();
    $stmt->close();

    $conn->commit();
    json_success('Redeemed', ['redemptionUid' => $redUid, 'cashbackMinor' => $cashMinor]);
} catch (Exception $e) {
    $conn->rollback();
    json_error($e->getMessage(), 400);
}
