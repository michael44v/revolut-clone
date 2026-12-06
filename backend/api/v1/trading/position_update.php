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
$hasStopLoss = array_key_exists('stopLoss', $input) && $input['stopLoss'] !== '' && $input['stopLoss'] !== null;
$hasTakeProfit = array_key_exists('takeProfit', $input) && $input['takeProfit'] !== '' && $input['takeProfit'] !== null;
$stopLoss = $hasStopLoss ? (float) $input['stopLoss'] : null;
$takeProfit = $hasTakeProfit ? (float) $input['takeProfit'] : null;

if (!$positionUid) json_error('positionUid required', 400);
if ($hasStopLoss && $stopLoss <= 0) json_error('Stop loss must be greater than zero', 400);
if ($hasTakeProfit && $takeProfit <= 0) json_error('Take profit must be greater than zero', 400);

$stmt = $conn->prepare("UPDATE positions SET stop_loss = ?, take_profit = ? WHERE position_uid = ? AND user_id = ? AND status = 'open'");
$stmt->bind_param("ddsi", $stopLoss, $takeProfit, $positionUid, $user['id']);
$stmt->execute();
$affected = $stmt->affected_rows;
$stmt->close();

if ($affected === 0) json_error('Position not found or not open', 404);
json_success('Position updated', [
    'positionUid' => $positionUid,
    'stopLoss' => $stopLoss,
    'takeProfit' => $takeProfit,
]);
