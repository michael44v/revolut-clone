<?php
/**
 * POST /api/v1/cards/delete
 *   { cardId }
 *
 * Permanently removes one of the user's own cards.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/validation.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    json_error('Method not allowed', 405);
}

$user = require_authenticated_user();
$conn = get_db_connection();
$input = get_json_input();
$cardId = sanitize_string($input['cardId'] ?? ($input['id'] ?? ''));

if (!$cardId) {
    json_error('Card ID required', 400);
}

$stmt = $conn->prepare("DELETE FROM cards WHERE user_id = ? AND card_uid = ?");
$stmt->bind_param("is", $user['id'], $cardId);
$stmt->execute();
$deleted = $stmt->affected_rows;
$stmt->close();

if ($deleted <= 0) {
    json_error('Card not found', 404);
}

json_success('Card deleted', ['cardId' => $cardId]);
