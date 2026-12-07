<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/investment_functions.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$positionUid = sanitize_string($input['positionUid'] ?? '');
if (!$positionUid) json_error('positionUid required', 400);

$conn->begin_transaction();
try {
    $stmt = $conn->prepare("SELECT p.id, p.user_id, p.market_id, p.side, p.leverage, p.size, p.entry_price, p.margin_minor, p.margin_currency, p.stop_loss, p.take_profit, p.status, m.symbol, m.last_price FROM positions p JOIN markets m ON m.id = p.market_id WHERE p.position_uid = ? AND p.user_id = ? LIMIT 1 FOR UPDATE");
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

    $entry = (float) $pos['entry_price'];
    $size = (float) $pos['size'];
    if ($pos['side'] === 'long') {
        $pnlUsd = ($price - $entry) * $size;
    } else {
        $pnlUsd = ($entry - $price) * $size;
    }
    $pnlMinor = (int) round($pnlUsd * 100);

    // New positions store margin in USD cents. Older rows stored satoshis;
    // convert those with the current BTC price before returning the margin.
    $marginCurrency = $pos['margin_currency'] ?? 'USD';
    $storedMarginMinor = (int) $pos['margin_minor'];
    if ($marginCurrency === 'BTC') {
        $stmt = $conn->prepare("SELECT last_price FROM markets WHERE symbol = 'BTC' LIMIT 1");
        $stmt->execute();
        $btcRow = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        $btcPrice = (float) ($btcRow['last_price'] ?? 0);
        if ($btcPrice <= 0) $btcPrice = $price;
        $marginUsd = ($storedMarginMinor / 100000000) * $btcPrice;
    } else {
        $marginUsd = $storedMarginMinor / 100;
    }

    // A loss is capped at the posted margin (liquidation).
    $returnMinor = max(0, (int) round(($marginUsd + $pnlUsd) * 100));

    // Margin and P&L settle back into the investing account the trade was funded from.
    $account = get_investment_account((int) $user['id']);
    $stmt = $conn->prepare("UPDATE investment_accounts SET balance_minor = balance_minor + ? WHERE id = ?");
    $stmt->bind_param("ii", $returnMinor, $account['id']);
    $stmt->execute();
    $stmt->close();

    $stmt = $conn->prepare("UPDATE positions SET status = 'closed', realized_pnl_minor = ?, closed_at = NOW() WHERE id = ?");
    $stmt->bind_param("ii", $pnlMinor, $pos['id']);
    $stmt->execute();
    $stmt->close();

    $tradeUid = 'trd_' . bin2hex(random_bytes(8));
    $side = ($pos['side'] === 'long') ? 'buy' : 'sell';
    $tradeEvent = 'close';
    $feeMinor = 0;
    $tradeCurrency = 'USD';
    $stmt = $conn->prepare("INSERT INTO trades (trade_uid, user_id, position_id, market_id, side, event_type, quantity, price, fee_minor, pnl_minor, currency) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    $stmt->bind_param("siiissddiis", $tradeUid, $user['id'], $pos['id'], $pos['market_id'], $side, $tradeEvent, $size, $price, $feeMinor, $pnlMinor, $tradeCurrency);
    $stmt->execute();
    $stmt->close();

    $conn->commit();
    json_success('Position closed', [
        'positionUid' => $positionUid,
        'exitPrice' => $price,
        'pnlMinor' => $pnlMinor,
        'pnlUsd' => round($pnlUsd, 2),
        'returnMinor' => $returnMinor,
        'investingAccount' => investment_snapshot((int) $user['id']),
    ]);
} catch (Exception $e) {
    $conn->rollback();
    json_error($e->getMessage(), 400);
}
