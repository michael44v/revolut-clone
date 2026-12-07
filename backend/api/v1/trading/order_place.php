<?php
require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';
require_once __DIR__ . '/../../../includes/transaction_functions.php';
require_once __DIR__ . '/../../../includes/investment_functions.php';

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();

$symbol = strtoupper(sanitize_string($input['symbol'] ?? ''));
$side = strtolower(sanitize_string($input['side'] ?? 'buy'));
$orderType = strtolower(sanitize_string($input['orderType'] ?? 'market'));
$leverage = (int) ($input['leverage'] ?? 1);
$quantity = (float) ($input['quantity'] ?? 0);
$limitPrice = isset($input['limitPrice']) ? (float) $input['limitPrice'] : null;
$stopPrice = isset($input['stopPrice']) ? (float) $input['stopPrice'] : null;
$stopLoss = isset($input['stopLoss']) ? (float) $input['stopLoss'] : null;
$takeProfit = isset($input['takeProfit']) ? (float) $input['takeProfit'] : null;
$idempotencyKey = $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? ($input['idempotencyKey'] ?? null);

if (!in_array($side, ['buy','sell'], true)) json_error('Invalid side', 400);
if (!in_array($orderType, ['market','limit','stop'], true)) json_error('Invalid order type', 400);
if ($quantity <= 0) json_error('Quantity must be positive', 400);
if ($leverage < 1) json_error('Leverage must be at least 1', 400);

if ($idempotencyKey) {
    $stmt = $conn->prepare("SELECT order_uid, status FROM trading_orders WHERE idempotency_key = ? LIMIT 1");
    $stmt->bind_param("s", $idempotencyKey);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if ($row) {
        json_success('Order already processed', ['orderUid' => $row['order_uid'], 'status' => $row['status']]);
    }
}

$stmt = $conn->prepare("SELECT id, symbol, leverage_cap, last_price FROM markets WHERE symbol = ? AND is_active = 1 LIMIT 1");
$stmt->bind_param("s", $symbol);
$stmt->execute();
$market = $stmt->get_result()->fetch_assoc();
$stmt->close();
if (!$market) json_error('Market not found', 404);
if ($leverage > (int)$market['leverage_cap']) json_error('Leverage exceeds cap for this market', 400);

$price = (float) ($market['last_price'] ?? 0);
if ($price <= 0) {
    $price = (float) ($input['price'] ?? 0);
    if ($price <= 0) json_error('Market price unavailable', 503);
}

// Margin is charged in USD from the investigating account only: the user
// decides how much to move into that pot, so trading never drains a wallet.
$marginMinor = (int) round((($quantity * $price) / $leverage) * 100);
if ($marginMinor <= 0) json_error('Order margin is too small', 400);

$account = get_investment_account((int) $user['id']);
if ($account['balanceMinor'] < $marginMinor) {
    json_error(sprintf(
        'Insufficient investing balance: need $%s, available $%s. Move funds into your investing account first.',
        number_format($marginMinor / 100, 2),
        number_format($account['balanceMinor'] / 100, 2)
    ), 400);
}

$conn->begin_transaction();
$stage = 'load investing account';
try {
    $stmt = $conn->prepare("SELECT balance_minor FROM investment_accounts WHERE id = ? FOR UPDATE");
    $stmt->bind_param("i", $account['id']);
    $stmt->execute();
    $lockedBalance = (int) ($stmt->get_result()->fetch_assoc()['balance_minor'] ?? 0);
    $stmt->close();

    if ($marginMinor > $lockedBalance) {
        throw new Exception('Insufficient investing balance');
    }

    $orderUid = 'ord_' . bin2hex(random_bytes(8));
    $status = ($orderType === 'market') ? 'filled' : 'pending';
    $filledAt = ($orderType === 'market') ? date('Y-m-d H:i:s') : null;

    $stage = 'insert order';
    $stmt = $conn->prepare("INSERT INTO trading_orders (order_uid, user_id, market_id, side, order_type, leverage, quantity, limit_price, stop_price, stop_loss, take_profit, margin_minor, status, idempotency_key, filled_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    $stmt->bind_param("siissidddddisss", $orderUid, $user['id'], $market['id'], $side, $orderType, $leverage, $quantity, $limitPrice, $stopPrice, $stopLoss, $takeProfit, $marginMinor, $status, $idempotencyKey, $filledAt);
    $stmt->execute();
    $orderId = $conn->insert_id;
    $stmt->close();

    $positionUid = null;
    if ($orderType === 'market') {
        $stage = 'debit investing account';
        $stmt = $conn->prepare("UPDATE investment_accounts SET balance_minor = balance_minor - ? WHERE id = ?");
        $stmt->bind_param("ii", $marginMinor, $account['id']);
        $stmt->execute();
        $stmt->close();

        $positionSide = ($side === 'buy') ? 'long' : 'short';
        $liqPrice = ($positionSide === 'long') ? $price * (1 - 1/$leverage) : $price * (1 + 1/$leverage);
        $positionUid = 'pos_' . bin2hex(random_bytes(8));
        $marginCurrency = 'USD';
        $positionStatus = 'open';

        $stage = 'insert position';
        $stmt = $conn->prepare("INSERT INTO positions (position_uid, user_id, market_id, order_id, side, leverage, size, entry_price, margin_minor, margin_currency, stop_loss, take_profit, liquidation_price, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
        $stmt->bind_param("siiisiddisddds", $positionUid, $user['id'], $market['id'], $orderId, $positionSide, $leverage, $quantity, $price, $marginMinor, $marginCurrency, $stopLoss, $takeProfit, $liqPrice, $positionStatus);
        $stmt->execute();
        $positionId = $conn->insert_id;
        $stmt->close();

        $tradeUid = 'trd_' . bin2hex(random_bytes(8));
        $tradeEvent = 'open';
        $feeMinor = 0;
        $tradePnlMinor = 0;
        $tradeCurrency = 'USD';
        $stage = 'insert trade';
        $stmt = $conn->prepare("INSERT INTO trades (trade_uid, user_id, position_id, market_id, order_id, side, event_type, quantity, price, fee_minor, pnl_minor, currency) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
        $stmt->bind_param("siiiissddiis", $tradeUid, $user['id'], $positionId, $market['id'], $orderId, $side, $tradeEvent, $quantity, $price, $feeMinor, $tradePnlMinor, $tradeCurrency);
        $stmt->execute();
        $stmt->close();
    }

    $conn->commit();

    $snapshot = investment_snapshot((int) $user['id']);

    json_success('Order placed', [
        'orderUid' => $orderUid,
        'status' => $status,
        'positionUid' => $positionUid,
        'marginMinor' => $marginMinor,
        'entryPrice' => $price,
        'investingAccount' => $snapshot,
    ]);
} catch (Exception $e) {
    $conn->rollback();
    json_error($stage . ': ' . $e->getMessage(), 400);
}
