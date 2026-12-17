<?php
/**
 * Main API Entry Point & Router for Local Built-in Server or Shared Hosting
 *
 * Handles both:
 *   https://host/api/v1/cards                  (domain root)
 *   https://host/revolut_api/backend/api/v1/cards  (subdirectory deployment)
 * and tolerates legacy `.php` request suffixes.
 */

require_once __DIR__ . '/config/cors.php';
handle_cors();

// A PHP fatal error would otherwise produce an empty 5xx body, which mobile
// clients can only report as "empty response". Emit JSON instead so the app can
// show a real message.
register_shutdown_function(static function (): void {
    $error = error_get_last();
    if (!$error || !in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
        return;
    }
    if (headers_sent()) {
        return;
    }
    http_response_code(500);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode([
        'success' => false,
        'message' => 'Server error: ' . $error['message'],
        'data' => null,
    ], JSON_UNESCAPED_SLASHES);
});

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$uri = rawurldecode(is_string($uri) ? $uri : '/');

if (str_contains($uri, '..')) {
    http_response_code(404);
    exit;
}

// Directory the API is served from, e.g. "/revolut_api/backend" or "" at the root.
$scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/index.php')), '/');
$path = $uri;
if ($scriptDir !== '' && $scriptDir !== '/' && str_starts_with($path, $scriptDir)) {
    $path = substr($path, strlen($scriptDir));
}
if ($path === '') {
    $path = '/';
}

// Normalize "/api/v1/cards.php" to "/api/v1/cards".
if (preg_match('#^/api/v1/(.+)\.php$#', $path, $matches)) {
    $path = '/api/v1/' . $matches[1];
}

$route = trim((string) preg_replace('#^/api/v1#', '', $path), '/');

$routeMap = [
    'auth/register' => 'api/v1/auth/register.php',
    'auth/login' => 'api/v1/auth/login.php',
    'auth/google' => 'api/v1/auth/google.php',
    'auth/otp/send' => 'api/v1/auth/otp_send.php',
    'auth/otp/verify' => 'api/v1/auth/otp_verify.php',
    'auth/otp/login-complete' => 'api/v1/auth/otp_login_complete.php',
    'auth/google/config' => 'api/v1/auth/google_config.php',
    'auth/google_config' => 'api/v1/auth/google_config.php',
    'auth/google/browser-complete' => 'api/v1/auth/google_browser_complete.php',
    'auth/google_browser_complete' => 'api/v1/auth/google_browser_complete.php',
    'auth/logout' => 'api/v1/auth/logout.php',
    'auth/me' => 'api/v1/auth/me.php',
    'auth/2fa/setup' => 'api/v1/auth/2fa_setup.php',
    'auth/2fa/verify' => 'api/v1/auth/2fa_verify.php',
    'auth/2fa/status' => 'api/v1/auth/2fa_status.php',
    'auth/2fa/disable' => 'api/v1/auth/2fa_disable.php',
    'auth/2fa/login' => 'api/v1/auth/2fa_login.php',
    'auth/pin/status' => 'api/v1/auth/pin_status.php',
    'auth/pin/setup' => 'api/v1/auth/pin_setup.php',
    'auth/pin/verify' => 'api/v1/auth/pin_verify.php',
    'auth/change_password' => 'api/v1/auth/change_password.php',
    'users/profile' => 'api/v1/users/profile.php',
    'users/lookup' => 'api/v1/users/lookup.php',
    'users/update_profile' => 'api/v1/users/update_profile.php',
    'users/update_avatar' => 'api/v1/users/update_avatar.php',
    'users/kyc' => 'api/v1/users/kyc.php',
    'wallets' => 'api/v1/wallets/index.php',
    'wallets/details' => 'api/v1/wallets/details.php',
    'wallets/transactions' => 'api/v1/wallets/transactions.php',
    'transactions' => 'api/v1/transactions/index.php',
    'transactions/details' => 'api/v1/transactions/details.php',
    'transfers/send' => 'api/v1/transfers/send.php',
    'transfers/request' => 'api/v1/transfers/request.php',
    'transfers/requests' => 'api/v1/transfers/requests_incoming.php',
    'transfers/requests/incoming' => 'api/v1/transfers/requests_incoming.php',
    'transfers/requests/outgoing' => 'api/v1/transfers/requests_outgoing.php',
    'transfers/requests/accept' => 'api/v1/transfers/requests_accept.php',
    'transfers/requests/decline' => 'api/v1/transfers/requests_decline.php',
    'transfers/requests/cancel' => 'api/v1/transfers/requests_cancel.php',
    'transfers/history' => 'api/v1/transfers/history.php',
    'contacts' => 'api/v1/contacts/index.php',
    'contacts/recent_sent' => 'api/v1/contacts/recent_sent.php',
    'exchange/rates' => 'api/v1/exchange/rates.php',
    'exchange/convert' => 'api/v1/exchange/convert.php',
    'invest/account' => 'api/v1/invest/account.php',
    'invest/deposit' => 'api/v1/invest/deposit.php',
    'invest/withdraw' => 'api/v1/invest/withdraw.php',
    'rates/all' => 'api/v1/rates/all.php',
    'crypto' => 'api/v1/crypto/index.php',
    'crypto/convert' => 'api/v1/crypto/convert.php',
    'crypto/buy' => 'api/v1/crypto/buy.php',
    'crypto/send' => 'api/v1/crypto/send.php',
    'crypto/deposit/info' => 'api/v1/crypto/deposit_info.php',
    'crypto/deposit/submit' => 'api/v1/crypto/deposit_submit.php',
    'crypto/deposit/list' => 'api/v1/crypto/deposit_list.php',
    'cards' => 'api/v1/cards/index.php',
    'cards/details' => 'api/v1/cards/details.php',
    'cards/create' => 'api/v1/cards/create.php',
    'cards/update_status' => 'api/v1/cards/update_status.php',
    'cards/delete' => 'api/v1/cards/delete.php',
    'analytics/dashboard' => 'api/v1/analytics/dashboard.php',
    'sync/state' => 'api/v1/sync/state.php',
    'notifications' => 'api/v1/notifications/index.php',
    'notifications/register_token' => 'api/v1/notifications/register_token.php',
    'notifications/mark_read' => 'api/v1/notifications/mark_read.php',
    'notifications/mark_all_read' => 'api/v1/notifications/mark_all_read.php',
    'dashboard' => 'api/v1/dashboard/index.php',
    'trading/markets' => 'api/v1/trading/markets.php',
    'trading/chart' => 'api/v1/trading/chart.php',
    'trading/price' => 'api/v1/trading/price_update.php',
    'trading/order' => 'api/v1/trading/order_place.php',
    'trading/positions' => 'api/v1/trading/positions_list.php',
    'trading/position/close' => 'api/v1/trading/position_close.php',
    'trading/position/update' => 'api/v1/trading/position_update.php',
    'trading/history' => 'api/v1/trading/trade_history.php',
    'travel/hotels/search' => 'api/v1/travel/hotels_search.php',
    'travel/hotels/book' => 'api/v1/travel/hotels_book.php',
    'travel/hotels/list' => 'api/v1/travel/hotels_list.php',
    'travel/esims/browse' => 'api/v1/travel/esims_browse.php',
    'travel/esims/purchase' => 'api/v1/travel/esims_purchase.php',
    'travel/esims/list' => 'api/v1/travel/esims_list.php',
    'travel/lounges/search' => 'api/v1/travel/lounges_search.php',
    'travel/lounges/purchase' => 'api/v1/travel/lounges_purchase.php',
    'travel/lounges/list' => 'api/v1/travel/lounges_list.php',
    'travel/insurance/eligibility' => 'api/v1/travel/insurance_eligibility.php',
    'travel/insurance/purchase' => 'api/v1/travel/insurance_purchase.php',
    'travel/insurance/list' => 'api/v1/travel/insurance_list.php',
    'travel/spend' => 'api/v1/travel/travel_spend.php',
    'rewards/balance' => 'api/v1/rewards/balance.php',
    'rewards/history' => 'api/v1/rewards/history.php',
    'rewards/redeem' => 'api/v1/rewards/redeem.php',
    'rewards/offers' => 'api/v1/rewards/offers.php',
    'support/chat/create' => 'api/v1/support/chat_create.php',
    'support/chat/message' => 'api/v1/support/chat_message.php',
    'support/chat/history' => 'api/v1/support/chat_history.php',
    'support/chat/list' => 'api/v1/support/chat_list.php',
    'support/chat/live-agent' => 'api/v1/support/chat_live_agent.php',
    'support/topics' => 'api/v1/support/topics.php',
    'support/phone' => 'api/v1/support/phone.php',
    'statements/list' => 'api/v1/statements/list.php',
    'statements/generate' => 'api/v1/statements/generate.php',
    'admin/logs' => 'logs_dashboard.php',
    'admin/users' => 'api/v1/admin/users.php',
    'admin/tables' => 'api/v1/admin/tables.php',
    'admin/table' => 'api/v1/admin/table.php',
    'admin/table/update' => 'api/v1/admin/table_update.php',
    'admin/table/insert' => 'api/v1/admin/table_insert.php',
    'admin/table/delete' => 'api/v1/admin/table_delete.php',
    'admin/metrics' => 'api/v1/admin/metrics.php',
    'admin/transactions' => 'api/v1/admin/transactions.php',
    'admin/kyc/decide' => 'api/v1/admin/kyc_decide.php',
    'admin/wallet/adjust' => 'api/v1/admin/wallet_adjust.php',
    'admin/deposits' => 'api/v1/admin/deposits.php',
    'admin/deposit/decide' => 'api/v1/admin/deposit_decide.php',
    'admin/transfers/pending' => 'api/v1/admin/transfers/pending.php',
    'admin/transfers/decide' => 'api/v1/admin/transfers/decide.php',
    'admin/transaction/reverse' => 'api/v1/admin/transaction_reverse.php',
    'admin/user/status' => 'api/v1/admin/user_status.php',
    'admin/user/update' => 'api/v1/admin/user_update.php',
    'admin/mail/recipients' => 'api/v1/admin/mail_recipients.php',
    'admin/mail/send' => 'api/v1/admin/send_mail.php',
    'admin/mail/status' => 'api/v1/admin/mail_status.php',
    'admin/mail/inbox' => 'api/v1/admin/mail_inbox.php',
    'admin/mail/inbox/message' => 'api/v1/admin/mail_inbox.php',
    'admin/support/chats' => 'api/v1/admin/support_chats.php',
    'admin/support/messages' => 'api/v1/admin/support_messages.php',
    'admin/support/reply' => 'api/v1/admin/support_reply.php',
    'admin/support/settings' => 'api/v1/admin/support_settings.php',
    'admin/wasender/status' => 'api/v1/admin/wasender_status.php',
    'logs' => 'logs_dashboard.php',
];

if ($route !== '' && isset($routeMap[$route])) {
    require __DIR__ . '/' . $routeMap[$route];
    exit;
}

header('Content-Type: application/json; charset=UTF-8');

if ($route === '') {
    echo json_encode([
        'success' => true,
        'message' => 'Revolut-Inspired FinTech Procedural PHP REST API v1 is active',
        'data' => [
            'version' => '1.1.0',
            'status' => 'healthy',
            'engine' => 'PHP ' . PHP_VERSION,
            'database' => 'MySQLi (Prepared Statements)',
            'routes' => count($routeMap),
        ],
    ], JSON_PRETTY_PRINT);
    exit;
}

http_response_code(404);
echo json_encode([
    'success' => false,
    'message' => "Unknown API route: {$route}",
    'data' => null,
], JSON_PRETTY_PRINT);
