<?php
/**
 * Procedural Card & Analytics helper functions
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/notification_functions.php';
require_once __DIR__ . '/wallet_functions.php';

function get_user_cards(int $userId): array {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT card_uid as id, type, brand, card_number_masked, card_number_encrypted, expiry, cvv, cardholder_name, is_frozen, gradient_start, gradient_end, accent_color, monthly_limit_minor, current_spend_minor, contactless_enabled, online_payments_enabled FROM cards WHERE user_id = ? ORDER BY id ASC");
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $res = $stmt->get_result();

    $cards = [];
    while ($row = $res->fetch_assoc()) {
        $cards[] = [
            'id' => $row['id'],
            'type' => $row['type'],
            'brand' => $row['brand'],
            'cardNumberMasked' => $row['card_number_masked'],
            'fullCardNumber' => chunk_split($row['card_number_encrypted'], 4, ' '),
            'expiry' => $row['expiry'],
            'cvv' => $row['cvv'],
            'cardholderName' => $row['cardholder_name'],
            'isFrozen' => (bool) $row['is_frozen'],
            'colorGradient' => [$row['gradient_start'], $row['gradient_end']],
            'accentColor' => $row['accent_color'],
            'monthlyLimit' => minor_to_amount((int) $row['monthly_limit_minor']),
            'currentSpend' => minor_to_amount((int) $row['current_spend_minor']),
            'contactlessEnabled' => (bool) $row['contactless_enabled'],
            'onlinePaymentsEnabled' => (bool) $row['online_payments_enabled']
        ];
    }
    $stmt->close();
    return $cards;
}

function toggle_card_freeze(int $userId, string $cardUid): ?array {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT id, brand, card_number_masked, is_frozen FROM cards WHERE user_id = ? AND card_uid = ? LIMIT 1");
    $stmt->bind_param("is", $userId, $cardUid);
    $stmt->execute();
    $res = $stmt->get_result();
    $card = $res->fetch_assoc();
    $stmt->close();

    if (!$card) return null;

    $newStatus = $card['is_frozen'] ? 0 : 1;
    $stmtUpdate = $conn->prepare("UPDATE cards SET is_frozen = ? WHERE id = ?");
    $stmtUpdate->bind_param("ii", $newStatus, $card['id']);
    $stmtUpdate->execute();
    $stmtUpdate->close();

    $statusWord = $newStatus ? 'frozen' : 'unfrozen';
    create_notification(
        $userId,
        'card',
        $newStatus ? 'Card Frozen' : 'Card Unfrozen',
        "{$card['brand']} card ({$card['card_number_masked']}) has been {$statusWord}.",
        'CreditCard'
    );

    $cards = get_user_cards($userId);
    foreach ($cards as $c) {
        if ($c['id'] === $cardUid) return $c;
    }
    return null;
}

/**
 * Monthly analytics computed from the real transaction ledger.
 *
 * All figures are reported in USD-equivalent amounts, converted with the same
 * exchange rates used by the wallet engine. `computedFromLedger` tells the
 * client that these numbers are authoritative instead of a seeded sample.
 */
function get_analytics_summary(int $userId): array {
    $conn = get_db_connection();
    $rates = get_all_rates_to_usd();
    $symbol = get_currency_symbol('USD');
    $monthStart = "DATE_FORMAT(CURDATE(), '%Y-%m-01')";

    // Month-to-date income and spending, grouped by currency.
    $stmt = $conn->prepare(
        "SELECT currency,
                COALESCE(SUM(CASE WHEN amount_minor < 0 THEN ABS(amount_minor) ELSE 0 END), 0) AS spent_minor,
                COALESCE(SUM(CASE WHEN amount_minor > 0 THEN amount_minor ELSE 0 END), 0) AS income_minor
         FROM transactions
         WHERE user_id = ? AND status = 'completed' AND created_at >= {$monthStart}
         GROUP BY currency"
    );
    $stmt->bind_param("i", $userId);
    $stmt->execute();
    $res = $stmt->get_result();

    $totalSpent = 0.0;
    $totalIncome = 0.0;

    while ($row = $res->fetch_assoc()) {
        $rate = (float) ($rates[$row['currency']] ?? 1.0);
        $totalSpent += minor_to_amount((int) $row['spent_minor']) * $rate;
        $totalIncome += minor_to_amount((int) $row['income_minor']) * $rate;
    }
    $stmt->close();

    $totalSpent = round($totalSpent, 2);
    $totalIncome = round($totalIncome, 2);

    // Spending breakdown by category (month-to-date, USD-equivalent).
    $stmtCat = $conn->prepare(
        "SELECT category, currency, COALESCE(SUM(ABS(amount_minor)), 0) AS spent_minor
         FROM transactions
         WHERE user_id = ? AND status = 'completed' AND amount_minor < 0 AND created_at >= {$monthStart}
         GROUP BY category, currency"
    );
    $stmtCat->bind_param("i", $userId);
    $stmtCat->execute();
    $catRes = $stmtCat->get_result();

    $categoryTotals = [];
    while ($row = $catRes->fetch_assoc()) {
        $rate = (float) ($rates[$row['currency']] ?? 1.0);
        $category = $row['category'] !== '' ? $row['category'] : 'General';
        if (!isset($categoryTotals[$category])) {
            $categoryTotals[$category] = 0.0;
        }
        $categoryTotals[$category] += minor_to_amount((int) $row['spent_minor']) * $rate;
    }
    $stmtCat->close();

    arsort($categoryTotals);

    $palette = ['#635BFF', '#F59E0B', '#0EA5E9', '#10B981', '#EC4899'];
    $categories = [];
    $index = 0;
    foreach (array_slice($categoryTotals, 0, 5, true) as $name => $amount) {
        $amount = round($amount, 2);
        $categories[] = [
            'name' => $name,
            'amount' => $amount,
            'percentage' => $totalSpent > 0 ? (int) round(($amount / $totalSpent) * 100) : 0,
            'color' => $palette[$index % count($palette)],
        ];
        $index++;
    }

    // Daily outflow for the last 7 days (including today), USD-equivalent.
    $trend = [];
    for ($i = 6; $i >= 0; $i--) {
        $day = date('Y-m-d', strtotime("-{$i} days"));
        $trend[$day] = ['day' => date('D', strtotime($day)), 'date' => $day, 'amount' => 0.0];
    }

    $stmtWeek = $conn->prepare(
        "SELECT DATE(created_at) AS spent_day, currency, COALESCE(SUM(ABS(amount_minor)), 0) AS spent_minor
         FROM transactions
         WHERE user_id = ? AND status = 'completed' AND amount_minor < 0
           AND created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
         GROUP BY spent_day, currency"
    );
    $stmtWeek->bind_param("i", $userId);
    $stmtWeek->execute();
    $weekRes = $stmtWeek->get_result();

    while ($row = $weekRes->fetch_assoc()) {
        $day = $row['spent_day'];
        if (!isset($trend[$day])) continue;
        $rate = (float) ($rates[$row['currency']] ?? 1.0);
        $trend[$day]['amount'] += minor_to_amount((int) $row['spent_minor']) * $rate;
    }
    $stmtWeek->close();

    $weeklyTrends = [];
    foreach ($trend as $entry) {
        $weeklyTrends[] = [
            'day' => $entry['day'],
            'date' => $entry['date'],
            'amount' => round($entry['amount'], 2),
        ];
    }

    return [
        'totalSpent' => $totalSpent,
        'totalIncome' => $totalIncome,
        'currency' => 'USD',
        'symbol' => $symbol,
        'categories' => $categories,
        'weeklyTrends' => $weeklyTrends,
        'computedFromLedger' => true,
        'periodStart' => date('Y-m-01'),
        'asOf' => date('c'),
    ];
}
