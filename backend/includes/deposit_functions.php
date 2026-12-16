<?php
/**
 * Crypto deposit requests.
 *
 * Every user sends crypto to the same three addresses. After the transfer the
 * user submits the asset, the amount in USD and the transaction hash. The
 * request stays "pending" until an admin approves it; approval credits the
 * amount to the user's USD wallet through the normal admin ledger path, so the
 * credit shows in the user's history and can be reversed like any other
 * transaction.
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/admin_functions.php';

/**
 * Asset code => display data, config key and the address used when the config
 * row is missing or still holds a placeholder.
 *
 * @return array<string, array>
 */
function crypto_deposit_asset_map(): array
{
    return [
        'BTC' => [
            'name' => 'Bitcoin',
            'network' => 'Bitcoin',
            'network_label' => 'BTC network',
            'config_key' => 'CRYPTO_DEPOSIT_ADDRESS_BTC',
            'default' => 'bc1qhvfRl8j5f5l7e5mXchsmzd5fya78dvu42hsr0f',
        ],
        'ETH' => [
            'name' => 'Ethereum',
            'network' => 'ERC20',
            'network_label' => 'ERC20',
            'config_key' => 'CRYPTO_DEPOSIT_ADDRESS_ETH',
            'default' => '0x114EF8befE2b903c16bF3812333690F3AD6dD406',
        ],
        'USDT' => [
            'name' => 'Tether USD',
            'network' => 'TRC20',
            'network_label' => 'TRC20',
            'config_key' => 'CRYPTO_DEPOSIT_ADDRESS_USDT',
            'default' => 'TDckiqKg59raHJbN1p69cP7jeDqjDPFLkL',
        ],
    ];
}

/**
 * Smallest accepted deposit, in USD.
 */
const CRYPTO_DEPOSIT_MIN_AMOUNT = 10.0;

function crypto_deposit_config_value(string $value, string $fallback): string
{
    $value = trim($value);
    if ($value === '' || stripos($value, 'to be added') !== false) {
        return $fallback;
    }
    return $value;
}

/**
 * The deposit addresses every user sees, read from app_config.
 *
 * @return array<int, array>
 */
function crypto_deposit_addresses(?mysqli $conn = null): array
{
    $conn = $conn ?: get_db_connection();
    $map = crypto_deposit_asset_map();

    $values = [];
    $stmt = $conn->prepare(
        "SELECT config_key, config_value FROM app_config WHERE config_key IN (?, ?, ?)"
    );
    $keys = array_column($map, 'config_key');
    if ($stmt) {
        $stmt->bind_param('sss', $keys[0], $keys[1], $keys[2]);
        $stmt->execute();
        $res = $stmt->get_result();
        while ($row = $res->fetch_assoc()) {
            $values[$row['config_key']] = (string) $row['config_value'];
        }
        $stmt->close();
    }

    $out = [];
    foreach ($map as $asset => $info) {
        $out[] = [
            'asset' => $asset,
            'name' => $info['name'],
            'network' => $info['network'],
            'networkLabel' => $info['network_label'],
            'address' => crypto_deposit_config_value($values[$info['config_key']] ?? '', $info['default']),
            'minAmount' => CRYPTO_DEPOSIT_MIN_AMOUNT,
            'creditCurrency' => 'USD',
        ];
    }
    return $out;
}

/**
 * Shape one deposit row for the API, without leaking internal ids.
 */
function crypto_deposit_format(array $row): array
{
    $amountMinor = (int) $row['amount_minor'];
    return [
        'id' => $row['deposit_uid'],
        'asset' => $row['asset'],
        'network' => $row['network'],
        'address' => $row['deposit_address'],
        'amount' => minor_to_amount($amountMinor),
        'amountMinor' => $amountMinor,
        'currency' => 'USD',
        'txHash' => $row['tx_hash'],
        'status' => $row['status'],
        'note' => $row['note'] ?? '',
        'transactionUid' => $row['transaction_uid'] ?? null,
        'reviewedAt' => $row['reviewed_at'] ?? null,
        'createdAt' => $row['created_at'] ?? null,
        'date' => !empty($row['created_at']) ? date('M j, Y g:i A', strtotime((string) $row['created_at'])) : '',
    ];
}

/**
 * One user's deposit requests, newest first.
 *
 * @return array<int, array>
 */
function crypto_deposit_list_for_user(int $userId, int $limit = 20): array
{
    $conn = get_db_connection();
    $stmt = $conn->prepare(
        "SELECT deposit_uid, asset, network, deposit_address, amount_minor, tx_hash, status, note, transaction_uid, reviewed_at, created_at
         FROM crypto_deposits WHERE user_id = ? ORDER BY id DESC LIMIT ?"
    );
    $stmt->bind_param('ii', $userId, $limit);
    $stmt->execute();
    $res = $stmt->get_result();

    $out = [];
    while ($row = $res->fetch_assoc()) {
        $out[] = crypto_deposit_format($row);
    }
    $stmt->close();
    return $out;
}

/**
 * Store a new pending deposit request for a user.
 *
 * @return array<string, mixed>
 */
function crypto_deposit_create(int $userId, string $asset, $amount, string $txHash): array
{
    $asset = strtoupper(trim($asset));
    $txHash = trim($txHash);
    $map = crypto_deposit_asset_map();

    if (!isset($map[$asset])) {
        throw new Exception('Choose a supported coin: BTC, ETH or USDT');
    }

    $value = validate_positive_amount($amount);
    if (!$value) {
        throw new Exception('Enter the amount you sent');
    }
    if ($value < CRYPTO_DEPOSIT_MIN_AMOUNT) {
        throw new Exception('The smallest accepted deposit is $' . number_format(CRYPTO_DEPOSIT_MIN_AMOUNT, 2));
    }

    if ($txHash === '') {
        throw new Exception('Enter the transaction hash of your transfer');
    }
    if (!preg_match('/^[A-Za-z0-9]{8,128}$/', $txHash)) {
        throw new Exception('The transaction hash is not valid. Paste the full hash from your wallet or exchange.');
    }

    $conn = get_db_connection();

    $stmtDup = $conn->prepare("SELECT id FROM crypto_deposits WHERE tx_hash = ? LIMIT 1");
    $stmtDup->bind_param('s', $txHash);
    $stmtDup->execute();
    if ($stmtDup->get_result()->fetch_assoc()) {
        $stmtDup->close();
        throw new Exception('This transaction hash was already submitted');
    }
    $stmtDup->close();

    $address = crypto_deposit_addresses($conn);
    $depositAddress = '';
    foreach ($address as $item) {
        if ($item['asset'] === $asset) {
            $depositAddress = $item['address'];
            break;
        }
    }

    $amountMinor = amount_to_minor((float) $value);
    $depositUid = 'dep_' . time() . '_' . bin2hex(random_bytes(4));
    $network = $map[$asset]['network'];

    $stmt = $conn->prepare(
        "INSERT INTO crypto_deposits (deposit_uid, user_id, asset, network, deposit_address, amount_minor, tx_hash, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')"
    );
    $stmt->bind_param('sisssis', $depositUid, $userId, $asset, $network, $depositAddress, $amountMinor, $txHash);
    $stmt->execute();
    $stmt->close();

    $stmtRow = $conn->prepare(
        "SELECT deposit_uid, asset, network, deposit_address, amount_minor, tx_hash, status, note, transaction_uid, reviewed_at, created_at
         FROM crypto_deposits WHERE deposit_uid = ? LIMIT 1"
    );
    $stmtRow->bind_param('s', $depositUid);
    $stmtRow->execute();
    $row = $stmtRow->get_result()->fetch_assoc();
    $stmtRow->close();

    return crypto_deposit_format($row ?: []);
}

/**
 * Every deposit request, for the admin panel.
 *
 * @return array<int, array>
 */
function admin_crypto_deposits(?string $status = null, int $limit = 200): array
{
    $conn = get_db_connection();
    $status = $status !== null ? strtolower(trim($status)) : '';
    if (!in_array($status, ['pending', 'approved', 'rejected'], true)) {
        $status = '';
    }

    $sql = "SELECT d.*, u.name AS user_name, u.email AS user_email, u.revtag AS user_revtag
            FROM crypto_deposits d
            LEFT JOIN users u ON u.id = d.user_id";
    if ($status !== '') {
        $sql .= ' WHERE d.status = ?';
    }
    $sql .= ' ORDER BY d.id DESC LIMIT ?';

    $stmt = $conn->prepare($sql);
    if ($status !== '') {
        $stmt->bind_param('si', $status, $limit);
    } else {
        $stmt->bind_param('i', $limit);
    }
    $stmt->execute();
    $res = $stmt->get_result();

    $out = [];
    while ($row = $res->fetch_assoc()) {
        $item = crypto_deposit_format($row);
        $item['userId'] = (int) $row['user_id'];
        $item['userName'] = $row['user_name'] ?? '';
        $item['userEmail'] = $row['user_email'] ?? '';
        $item['userTag'] = $row['user_revtag'] ?? '';
        $out[] = $item;
    }
    $stmt->close();
    return $out;
}

/**
 * Approve or reject a pending deposit. Approval credits the USD wallet.
 *
 * @return array<string, mixed>
 */
function admin_decide_crypto_deposit(int $adminId, string $depositRef, string $decision, string $note = '', string $source = ''): array {
    $depositRef = trim($depositRef);
    $decision = strtolower(trim($decision));
    $note = trim($note);

    if ($depositRef === '') {
        throw new Exception('depositId is required');
    }
    if (!in_array($decision, ['approve', 'reject', 'approved', 'rejected'], true)) {
        throw new Exception('decision must be approve or reject');
    }
    $approved = str_starts_with($decision, 'approve');

    $conn = get_db_connection();
    $stmt = $conn->prepare(
        "SELECT id, deposit_uid, user_id, asset, network, amount_minor, tx_hash, status
         FROM crypto_deposits WHERE deposit_uid = ? OR id = ? LIMIT 1"
    );
    $idAsInt = ctype_digit($depositRef) ? (int) $depositRef : 0;
    $stmt->bind_param('si', $depositRef, $idAsInt);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        throw new Exception('Deposit request not found');
    }
    if ($row['status'] !== 'pending') {
        throw new Exception('This deposit request is already ' . $row['status']);
    }

    $userId = (int) $row['user_id'];
    $transactionUid = null;

    if ($approved) {
        $creditNote = 'Crypto deposit ' . $row['asset'] . ' (' . $row['network'] . ') approved';
        if ($note !== '') {
            $creditNote .= ' — ' . $note;
        }
        $source = trim($source);
        if ($source === '') {
            $source = $row['asset'] . ' crypto deposit';
        }
        $result = admin_adjust_wallet(
            $adminId,
            $userId,
            'USD',
            (int) $row['amount_minor'],
            'credit',
            $creditNote,
            $source
        );
        $transactionUid = $result['transaction_uid'] ?? null;
    }

    $status = $approved ? 'approved' : 'rejected';
    $noteValue = $note !== '' ? $note : null;

    $stmtUpdate = $conn->prepare(
        "UPDATE crypto_deposits
         SET status = ?, admin_id = ?, note = ?, transaction_uid = ?, reviewed_at = NOW()
         WHERE id = ? AND status = 'pending'"
    );
    $stmtUpdate->bind_param('sissi', $status, $adminId, $noteValue, $transactionUid, $row['id']);
    $stmtUpdate->execute();
    $stmtUpdate->close();

    return [
        'id' => $row['deposit_uid'],
        'status' => $status,
        'userId' => $userId,
        'amount' => minor_to_amount((int) $row['amount_minor']),
        'currency' => 'USD',
        'transactionUid' => $transactionUid,
        'wallet' => $approved ? get_wallet_by_currency($userId, 'USD') : null,
    ];
}
