<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$positionUid = sanitize_string($input['positionUid'] ?? '');
if (!$positionUid) json_error('positionUid required', 400);

$conn->begin_transaction();
try {
    $stmt = $conn->prepare("SELECT p.id, p.user_id, p.market_id, p.side, p.leverage, p.size, p.entry_price, p.margin_minor, p.stop_loss, p.take_profit, p.status, m.symbol, m.last_price FROM positions p JOIN markets m ON m.id = p.market_id WHERE p.position_uid = ? AND p.user_id = ? LIMIT 1 FOR UPDATE");
    $stmt->bind_param("si", $positionUid, $user['id']);
    $stmt->execute();
    $pos = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$pos) json_error('Position not found', 404);
    if ($pos['status'] !== 'open') json_error('Position already closed', 400);

    $price = (float) ($pos['last_price'] ?? 0);
    if ($price <= 0) {
        $price = (float) ($input['price'] ?? 0);
        if ($price <= 0) json_error('Market price unavailable', 503);
    }

    $entry = (float)$pos['entry_price'];
    $size = (float)$pos['size'];
    if ($pos['side'] === 'long') {
        $pnlUsd = ($price - $entry) * $size;
    } else {
        $pnlUsd = ($entry - $price) * $size;
    }

    // Convert PnL USD to BTC minor
    $stmt = $conn->prepare("SELECT last_price FROM markets WHERE symbol = 'BTC' LIMIT 1");
    $stmt->execute();
    $btcRow = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    $btcPrice = (float) ($btcRow['last_price'] ?? 0);
    if ($btcPrice <= 0) $btcPrice = $price;
    $pnlBtc = $pnlUsd / $btcPrice;
    $pnlMinor = (int) round($pnlBtc * 100000000);

    $marginMinor = (int) $pos['margin_minor'];
    $returnMinor = $marginMinor + $pnlMinor;

    // Update BTC wallet
    $stmt = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE user_id = ? AND currency = 'BTC'");
    $stmt->bind_param("ii", $returnMinor, $user['id']);
    $stmt->execute();
    $stmt->close();

    // Update position
    $stmt = $conn->prepare("UPDATE positions SET status = 'closed', realized_pnl_minor = ?, closed_at = NOW() WHERE id = ?");
    $stmt->bind_param("ii", $pnlMinor, $pos['id']);
    $stmt->execute();
    $stmt->close();

    // Trade record
    $tradeUid = 'trd_' . bin2hex(random_bytes(8));
    $stmt = $conn->prepare("INSERT INTO trades (trade_uid, user_id, position_id, market_id, side, event_type, quantity, price, fee_minor, pnl_minor, currency) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    $side = ($pos['side'] === 'long') ? 'buy' : 'sell';
    $stmt->bind_param("siiissdddds", $tradeUid, $user['id'], $pos['id'], $pos['market_id'], $side, 'close', $size, $price, 0, $pnlMinor, 'BTC');
    // fix types: quantity/price decimals d, pnl_minor int -> use i
    $stmt->close();

    $stmt = $conn->prepare("INSERT INTO trades (trade_uid, user_id, position_id, market_id, side, event_type, quantity, price, fee_minor, pnl_minor, currency) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    $stmt->bind_param("siiisiddidi", $tradeUid, $user['id'], $pos['id'], $pos['market_id'], $side, 'close', $size, $price, 0, $pnlMinor, 'BTC');
    // types count: s i i i i s d d i i s? Let's just use all string-ish via s for safety
    $stmt->close();

    $stmt = $conn->prepare("INSERT INTO trades (trade_uid, user_id, position_id, market_id, side, event_type, quantity, price, fee_minor, pnl_minor, currency) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    $stmt->bind_param("sssssssssss", $tradeUid, $user['id'], $pos['id'], $pos['market_id'], $side, 'close', $size, $price, 0, $pnlMinor, 'BTC');
    $stmt->execute();
    $stmt->close();

    $conn->commit();
    json_success('Position closed', [
        'positionUid' => $positionUid,
        'exitPrice' => $price,
        'pnlMinor' => $pnlMinor,
        'returnMinor' => $returnMinor,
    ]);
} catch (Exception $e) {
    $conn->rollback();
    json_error($e->getMessage(), 400);
}
EOF
echo done