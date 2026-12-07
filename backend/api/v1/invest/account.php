<?php
/**
 * GET /api/v1/invest/account
 *
 * The investing pot balance, live open-position P&L, realised P&L, equity,
 * net deposits and the resulting ROI percentage.
 */

require_once __DIR__ . '/../../../config/cors.php';
handle_cors();

require_once __DIR__ . '/../../../includes/response.php';
require_once __DIR__ . '/../../../includes/auth.php';
require_once __DIR__ . '/../../../includes/investment_functions.php';

$user = require_authenticated_user();

json_success('Investing account retrieved', [
    'account' => investment_snapshot((int) $user['id']),
]);
