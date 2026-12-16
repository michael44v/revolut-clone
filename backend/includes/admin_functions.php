<?php
/**
 * Admin-only money and account operations.
 *
 * Anything that moves money goes through one of these helpers: it runs in a
 * database transaction, keeps the double-entry ledger balanced and writes a
 * normal transaction row, so an admin adjustment shows in the user's history
 * exactly like a real movement of funds (and can itself be reversed).
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/wallet_functions.php';
require_once __DIR__ . '/crypto_functions.php';
require_once __DIR__ . '/notification_functions.php';
require_once __DIR__ . '/user_status.php';

/**
 * Wallet defaults used when an admin adds funds in a currency the user has
 * never held. Mirrors initialize_user_starter_wallets().
 */
function admin_wallet_template(string $currency): array {
    $templates = [
        'USD' => ['US Dollar', '$', '🇺🇸', '9102837461', '021000021', 'US89BANK0210000219102837461', 'REVUS33X'],
        'GBP' => ['British Pound', '£', '🇬🇧', '58392019', '04-00-75', 'GB29REVO04007558392019', 'REVOGB2L'],
        'EUR' => ['Euro', '€', '🇪🇺', '1029384756', null, 'LT12325000001029384756', 'REVOLT21'],
        'CAD' => ['Canadian Dollar', 'C$', '🇨🇦', '7301928374', null, 'CA123456789012345678', 'REVOCAD1'],
    ];

    return $templates[$currency] ?? [$currency . ' Wallet', $currency, '🏦', null, null, null, null];
}

function admin_ensure_wallet(int $userId, string $currency): array {
    $wallet = get_wallet_by_currency($userId, $currency);
    if ($wallet) {
        return $wallet;
    }

    [$name, $symbol, $flag, $accountNumber, $routingNumber, $iban, $bic] = admin_wallet_template($currency);
    $conn = get_db_connection();
    $walletUid = 'wlt_' . strtolower($currency) . '_' . bin2hex(random_bytes(4));

    $stmt = $conn->prepare("INSERT INTO wallets (wallet_uid, user_id, currency, name, symbol, flag, balance_minor, is_primary, account_number, routing_number, iban, bic) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)");
    $stmt->bind_param("sissssssss", $walletUid, $userId, $currency, $name, $symbol, $flag, $accountNumber, $routingNumber, $iban, $bic);
    $stmt->execute();
    $stmt->close();

    return get_wallet_by_currency($userId, $currency);
}

function admin_is_crypto_asset(string $currency): bool {
    return !in_array(strtoupper($currency), ['USD', 'GBP', 'EUR', 'CAD'], true);
}

/**
 * Add or deduct fiat funds. Direction is "credit" (add) or "debit" (deduct);
 * amountMinor is always a positive integer of minor units.
 */
function admin_adjust_wallet(int $adminId, int $userId, string $currency, int $amountMinor, string $direction, string $note = '', string $source = ''): array {
    $currency = strtoupper(trim($currency));
    $direction = strtolower(trim($direction));
    $note = trim($note);
    $source = trim($source);

    if ($amountMinor <= 0) {
        throw new Exception('Amount must be greater than zero');
    }
    if (!in_array($direction, ['credit', 'debit'], true)) {
        throw new Exception('Direction must be credit or debit');
    }
    if (!validate_supported_currency($currency)) {
        throw new Exception('Unsupported currency');
    }

    $conn = get_db_connection();
    $wallet = admin_ensure_wallet($userId, $currency);
    if (!$wallet) {
        throw new Exception("Could not open a {$currency} wallet for this user");
    }

    $conn->begin_transaction();
    try {
        $stmtLock = $conn->prepare("SELECT balance_minor FROM wallets WHERE id = ? FOR UPDATE");
        $stmtLock->bind_param('i', $wallet['internalId']);
        $stmtLock->execute();
        $lock = $stmtLock->get_result()->fetch_assoc();
        $stmtLock->close();

        $balance = (int) ($lock['balance_minor'] ?? 0);
        $delta = $direction === 'credit' ? $amountMinor : -$amountMinor;

        if ($balance + $delta < 0) {
            throw new Exception("Insufficient balance: wallet holds {$wallet['symbol']}" . number_format(minor_to_amount($balance), 2));
        }

        $stmtUpdate = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE id = ?");
        $stmtUpdate->bind_param('ii', $delta, $wallet['internalId']);
        $stmtUpdate->execute();
        $stmtUpdate->close();

        $symbol = get_currency_symbol($currency);
        $txUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
        $title = $direction === 'credit' ? 'Funds Deposited' : 'Funds deducted by admin';
        $subtitle = $note !== '' ? $note : 'Manual adjustment by support';
        $category = 'Admin';
        $iconName = $direction === 'credit' ? 'ArrowDownLeft' : 'ArrowUpRight';
        $type = $direction;
        $status = 'completed';
        $reference = 'ADM-' . strtoupper($direction) . '-' . substr((string) time(), -6);
        $amountValue = $delta;
        $counterparty = $source !== '' ? $source : null;
        $metadata = json_encode(['adminId' => $adminId, 'note' => $note, 'source' => $source]);

        $stmtTx = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference, counterparty_name, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        $stmtTx->bind_param("siissssssssisss", $txUid, $userId, $wallet['internalId'], $title, $subtitle, $category, $iconName, $type, $status, $currency, $symbol, $amountValue, $reference, $counterparty, $metadata);
        $stmtTx->execute();
        $txId = $stmtTx->insert_id;
        $stmtTx->close();

        $entryType = $direction === 'credit' ? 'credit' : 'debit';
        $desc = ($direction === 'credit' ? 'Admin credit: ' : 'Admin debit: ') . $currency . ' ' . number_format(minor_to_amount($amountMinor), 2);
        $stmtLedger = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, ?, ?, ?, ?, ?)");
        $stmtLedger->bind_param('iisiss', $txId, $wallet['internalId'], $entryType, $amountMinor, $currency, $desc);
        $stmtLedger->execute();
        $stmtLedger->close();

        $conn->commit();
    } catch (Throwable $e) {
        $conn->rollback();
        throw $e;
    }

    try {
        create_notification(
            $userId,
            'transfer',
            $direction === 'credit' ? 'Funds Added' : 'Funds Deducted',
            ($direction === 'credit' ? 'An administrator added ' : 'An administrator deducted ')
                . get_currency_symbol($currency) . number_format(minor_to_amount($amountMinor), 2)
                . " on your {$currency} wallet." . ($note !== '' ? " Note: {$note}" : ''),
            $direction === 'credit' ? 'ArrowDownLeft' : 'ArrowUpRight'
        );
    } catch (Throwable $e) {
        // Money already moved; never fail the response over a notification.
    }

    return [
        'wallet' => get_wallet_by_currency($userId, $currency),
        'transaction_uid' => $txUid,
        'direction' => $direction,
        'amount' => minor_to_amount($amountMinor),
    ];
}

/**
 * Reverse a completed transaction: every ledger leg is posted back the other
 * way (fiat wallets and crypto holdings), the original is marked cancelled and
 * a visible "Reversal" transaction is written to the user's history.
 */
function admin_reverse_transaction(int $adminId, string $transactionRef, string $note = ''): array {
    $transactionRef = trim($transactionRef);
    $note = trim($note);
    if ($transactionRef === '') {
        throw new Exception('Transaction id is required');
    }

    $conn = get_db_connection();

    $stmtTx = $conn->prepare("SELECT id, transaction_uid, user_id, wallet_id, title, category, type, status, currency, symbol, amount_minor, reference, counterparty_name FROM transactions WHERE transaction_uid = ? OR id = ? LIMIT 1");
    $idAsInt = ctype_digit($transactionRef) ? (int) $transactionRef : 0;
    $stmtTx->bind_param('si', $transactionRef, $idAsInt);
    $stmtTx->execute();
    $tx = $stmtTx->get_result()->fetch_assoc();
    $stmtTx->close();

    if (!$tx) {
        throw new Exception('Transaction not found');
    }
    if ($tx['status'] === 'cancelled') {
        throw new Exception('This transaction is already reversed or cancelled');
    }

    $userId = (int) $tx['user_id'];
    $txId = (int) $tx['id'];

    $stmtLedger = $conn->prepare("SELECT id, wallet_id, entry_type, amount_minor, currency, description FROM ledger_entries WHERE transaction_id = ? ORDER BY id ASC");
    $stmtLedger->bind_param('i', $txId);
    $stmtLedger->execute();
    $ledgerRes = $stmtLedger->get_result();
    $entries = [];
    while ($row = $ledgerRes->fetch_assoc()) {
        $entries[] = $row;
    }
    $stmtLedger->close();

    if (empty($entries)) {
        throw new Exception('This transaction has no ledger entries, so there is nothing to reverse');
    }

    $conn->begin_transaction();
    try {
        foreach ($entries as $entry) {
            $amount = (int) $entry['amount_minor'];
            $currency = strtoupper($entry['currency']);
            $walletId = $entry['wallet_id'] !== null ? (int) $entry['wallet_id'] : null;

            if ($walletId !== null) {
                $stmtW = $conn->prepare("SELECT balance_minor FROM wallets WHERE id = ? FOR UPDATE");
                $stmtW->bind_param('i', $walletId);
                $stmtW->execute();
                $walletRow = $stmtW->get_result()->fetch_assoc();
                $stmtW->close();
                if (!$walletRow) {
                    throw new Exception('Wallet for a ledger entry no longer exists');
                }

                $delta = $entry['entry_type'] === 'debit' ? $amount : -$amount;
                if ((int) $walletRow['balance_minor'] + $delta < 0) {
                    throw new Exception(
                        'Cannot reverse: the user has already spent these funds (balance '
                        . number_format(minor_to_amount((int) $walletRow['balance_minor']), 2)
                        . ', needs ' . number_format(minor_to_amount(abs($delta)), 2)
                        . '). Deduct funds or reverse the spending transaction first.'
                    );
                }

                $stmtAdjust = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE id = ?");
                $stmtAdjust->bind_param('ii', $delta, $walletId);
                $stmtAdjust->execute();
                $stmtAdjust->close();
                continue;
            }

            // Crypto leg: wallet_id NULL, amount stored as asset units.
            $stmtHolding = $conn->prepare("SELECT id, units FROM crypto_holdings WHERE user_id = ? AND asset = ? LIMIT 1 FOR UPDATE");
            $stmtHolding->bind_param('is', $userId, $currency);
            $stmtHolding->execute();
            $holding = $stmtHolding->get_result()->fetch_assoc();
            $stmtHolding->close();

            if (!$holding) {
                continue;
            }

            $unitsDelta = $entry['entry_type'] === 'debit' ? $amount : -$amount;
            if ((int) $holding['units'] + $unitsDelta < 0) {
                throw new Exception("Cannot reverse: the user no longer holds enough {$currency}");
            }

            $stmtUnits = $conn->prepare("UPDATE crypto_holdings SET units = units + ? WHERE id = ?");
            $stmtUnits->bind_param('ii', $unitsDelta, $holding['id']);
            $stmtUnits->execute();
            $stmtUnits->close();
        }

        // Write the mirror ledger so the original and its reversal both stay auditable.
        $stmtRevTx = $conn->prepare("INSERT INTO transactions (transaction_uid, user_id, wallet_id, title, subtitle, category, icon_name, type, status, currency, symbol, amount_minor, reference, counterparty_name, metadata_json) VALUES (?, ?, ?, ?, ?, 'Reversal', 'RotateCcw', ?, 'completed', ?, ?, ?, ?, ?, ?)");
        $revUid = 'tx_' . time() . '_' . bin2hex(random_bytes(3));
        $revTitle = 'Reversal: ' . $tx['title'];
        $revSubtitle = $note !== '' ? $note : 'Reversed by an administrator';
        $revType = $tx['type'] === 'credit' ? 'debit' : 'credit';
        $revAmount = -1 * (int) $tx['amount_minor'];
        $revReference = 'REV-' . substr((string) time(), -6);
        $revMeta = json_encode([
            'reversalOf' => $tx['transaction_uid'],
            'adminId' => $adminId,
            'note' => $note,
        ]);
        $revWalletId = $tx['wallet_id'] !== null ? (int) $tx['wallet_id'] : null;
        $revCurrency = $tx['currency'];
        $revSymbol = $tx['symbol'];
        $revCounterparty = $tx['counterparty_name'];
        $stmtRevTx->bind_param('siisssssisss', $revUid, $userId, $revWalletId, $revTitle, $revSubtitle, $revType, $revCurrency, $revSymbol, $revAmount, $revReference, $revCounterparty, $revMeta);
        $stmtRevTx->execute();
        $revTxId = $stmtRevTx->insert_id;
        $stmtRevTx->close();

        foreach ($entries as $entry) {
            $opposite = $entry['entry_type'] === 'debit' ? 'credit' : 'debit';
            $desc = 'Reversal of ledger #' . $entry['id'];
            $entryWallet = $entry['wallet_id'] !== null ? (int) $entry['wallet_id'] : null;
            $entryAmount = (int) $entry['amount_minor'];
            $entryCurrency = $entry['currency'];

            $stmtEntry = $conn->prepare("INSERT INTO ledger_entries (transaction_id, wallet_id, entry_type, amount_minor, currency, description) VALUES (?, ?, ?, ?, ?, ?)");
            $stmtEntry->bind_param('iisiss', $revTxId, $entryWallet, $opposite, $entryAmount, $entryCurrency, $desc);
            $stmtEntry->execute();
            $stmtEntry->close();
        }

        $stmtCancel = $conn->prepare("UPDATE transactions SET status = 'cancelled' WHERE id = ?");
        $stmtCancel->bind_param('i', $txId);
        $stmtCancel->execute();
        $stmtCancel->close();

        $conn->commit();
    } catch (Throwable $e) {
        $conn->rollback();
        throw $e;
    }

    try {
        create_notification(
            $userId,
            'transfer',
            'Transaction Reversed',
            'A transaction of ' . $tx['symbol'] . number_format(abs((int) $tx['amount_minor']) / 100, 2)
                . " was reversed by an administrator." . ($note !== '' ? " Note: {$note}" : ''),
            'RotateCcw'
        );
    } catch (Throwable $e) {
        // Reversal is committed; ignore notification failures.
    }

    return [
        'reversed' => $tx['transaction_uid'],
        'reversal' => $revUid,
        'status' => 'cancelled',
        'userId' => $userId,
        'wallets' => get_user_wallets($userId),
    ];
}

/**
 * Edit the profile fields an admin is allowed to change, with an optional
 * password reset (the panel never has to handle password hashes).
 */
function admin_update_user(int $adminId, int $userId, array $fields): array {
    $conn = get_db_connection();

    $allowed = ['name', 'email', 'phone', 'revtag', 'tier', 'kyc_status', 'avatar_url', 'password'];
    $sets = [];
    $params = [];
    $types = '';

    foreach ($allowed as $field) {
        if (!array_key_exists($field, $fields)) {
            continue;
        }
        $value = $fields[$field];
        $value = is_string($value) ? trim($value) : $value;

        if ($field === 'password') {
            if (!is_string($value) || strlen($value) < 6) {
                throw new Exception('Password must be at least 6 characters');
            }
            $hash = password_hash($value, PASSWORD_BCRYPT);
            $sets[] = '`password_hash` = ?';
            $params[] = $hash;
            $types .= 's';
            continue;
        }

        if ($field === 'email' && !validate_email((string) $value)) {
            throw new Exception('Invalid email address');
        }
        if ($field === 'kyc_status' && !in_array($value, ['unverified', 'pending', 'verified', 'rejected'], true)) {
            throw new Exception('Invalid KYC status');
        }
        if ($field === 'revtag') {
            $value = '@' . ltrim((string) $value, '@');
        }
        if ($field === 'phone' && $value === '') {
            $value = null;
        }
        if ($field === 'avatar_url' && $value === '') {
            $value = null;
        }

        $sets[] = "`{$field}` = ?";
        $params[] = $value;
        $types .= 's';
    }

    if (empty($sets)) {
        throw new Exception('No editable fields were supplied');
    }

    $stmtUser = $conn->prepare("SELECT id FROM users WHERE id = ? LIMIT 1");
    $stmtUser->bind_param('i', $userId);
    $stmtUser->execute();
    if (!$stmtUser->get_result()->fetch_assoc()) {
        $stmtUser->close();
        throw new Exception('User not found');
    }
    $stmtUser->close();

    $params[] = $userId;
    $types .= 'i';
    $sql = 'UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?';

    try {
        $stmt = $conn->prepare($sql);
        $stmt->bind_param($types, ...$params);
        $stmt->execute();
        $stmt->close();
    } catch (Throwable $e) {
        throw new Exception('Update failed: ' . $e->getMessage());
    }

    $stmtOut = $conn->prepare("SELECT id, user_uid, name, email, phone, revtag, kyc_status, tier, avatar_url, is_admin FROM users WHERE id = ? LIMIT 1");
    $stmtOut->bind_param('i', $userId);
    $stmtOut->execute();
    $updated = $stmtOut->get_result()->fetch_assoc();
    $stmtOut->close();

    return ['user' => $updated, 'updatedBy' => $adminId];
}
