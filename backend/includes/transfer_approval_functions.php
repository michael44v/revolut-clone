<?php
require_once __DIR__ . '/transaction_functions.php';

function admin_list_pending_transfers(): array {
    ensure_pending_transfers_table();
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT pt.*, su.revtag AS sender_tag, su.name AS sender_name, ru.revtag AS recipient_tag, ru.name AS recipient_name FROM pending_transfers pt LEFT JOIN users su ON su.id = pt.sender_user_id LEFT JOIN users ru ON ru.id = pt.recipient_user_id WHERE pt.status = 'pending' ORDER BY pt.id DESC");
    $stmt->execute();
    $res = $stmt->get_result();
    $rows = [];
    while ($r = $res->fetch_assoc()) {
        $rows[] = [
            'id' => (int) $r['id'],
            'transferUid' => $r['transfer_uid'],
            'senderUserId' => (int) $r['sender_user_id'],
            'senderTag' => $r['sender_tag'] ?: $r['sender_name'],
            'recipientUserId' => (int) $r['recipient_user_id'],
            'recipientTag' => $r['recipient_tag'] ?: $r['recipient_name'],
            'isCrypto' => (bool) $r['is_crypto'],
            'asset' => $r['asset'],
            'amountMinor' => (int) $r['amount_minor'],
            'amount' => minor_to_amount((int) $r['amount_minor']),
            'status' => $r['status'],
            'createdAt' => $r['created_at'],
        ];
    }
    $stmt->close();
    return $rows;
}

function admin_decide_pending_transfer(int $adminId, string $transferRef, string $decision): array {
    $decision = strtolower(trim($decision));
    if (!in_array($decision, ['approve', 'reject'], true)) {
        throw new Exception('Decision must be approve or reject');
    }
    ensure_pending_transfers_table();
    $conn = get_db_connection();
    $conn->begin_transaction();
    try {
        $stmt = $conn->prepare("SELECT * FROM pending_transfers WHERE (transfer_uid = ? OR id = ?) AND status = 'pending' LIMIT 1 FOR UPDATE");
        $idInt = (int) $transferRef;
        $stmt->bind_param("si", $transferRef, $idInt);
        $stmt->execute();
        $pt = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$pt) {
            throw new Exception('Pending transfer not found');
        }

        $senderUserId = (int) $pt['sender_user_id'];
        $recipientUserId = (int) $pt['recipient_user_id'];
        $isCrypto = (bool) $pt['is_crypto'];
        $asset = $pt['asset'];
        $amountMinor = (int) $pt['amount_minor'];
        $senderTxUid = $pt['sender_tx_uid'];
        $recipientTxUid = $pt['recipient_tx_uid'];

        if ($decision === 'approve') {
            if ($isCrypto) {
                // credit recipient holding
                $name = $asset === 'BTC' ? 'Bitcoin' : ($asset === 'ETH' ? 'Ethereum' : $asset);
                $stmtUpsert = $conn->prepare("INSERT INTO crypto_holdings (user_id, asset, name, units) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE units = units + VALUES(units)");
                $stmtUpsert->bind_param("issi", $recipientUserId, $asset, $name, $amountMinor);
                $stmtUpsert->execute();
                $stmtUpsert->close();
            } else {
                $recipWallet = get_wallet_by_currency($recipientUserId, $asset);
                if (!$recipWallet) {
                    $walletUid = 'wlt_' . strtolower($asset) . '_' . bin2hex(random_bytes(4));
                    $sym = get_currency_symbol($asset);
                    $wName = $asset . ' Wallet';
                    $stmtNewWallet = $conn->prepare("INSERT INTO wallets (wallet_uid, user_id, currency, name, symbol, flag, balance_minor, is_primary) VALUES (?, ?, ?, ?, ?, '', 0, 0)");
                    $stmtNewWallet->bind_param("sisss", $walletUid, $recipientUserId, $asset, $wName, $sym);
                    $stmtNewWallet->execute();
                    $stmtNewWallet->close();
                    $recipWallet = get_wallet_by_currency($recipientUserId, $asset);
                }
                $stmtCredit = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE id = ?");
                $stmtCredit->bind_param("ii", $amountMinor, $recipWallet['internalId']);
                $stmtCredit->execute();
                $stmtCredit->close();
            }
            // mark txs completed
            $stmtUpd = $conn->prepare("UPDATE transactions SET status = 'completed' WHERE transaction_uid = ? OR transaction_uid = ?");
            $stmtUpd->bind_param("ss", $senderTxUid, $recipientTxUid);
            $stmtUpd->execute();
            $stmtUpd->close();
            $newStatus = 'approved';
        } else {
            // reject: refund sender
            if ($isCrypto) {
                $stmtRefund = $conn->prepare("UPDATE crypto_holdings SET units = units + ? WHERE user_id = ? AND asset = ?");
                $stmtRefund->bind_param("iis", $amountMinor, $senderUserId, $asset);
                $stmtRefund->execute();
                $stmtRefund->close();
            } else {
                $senderWallet = get_wallet_by_currency($senderUserId, $asset);
                if ($senderWallet) {
                    $stmtRefund = $conn->prepare("UPDATE wallets SET balance_minor = balance_minor + ? WHERE id = ?");
                    $stmtRefund->bind_param("ii", $amountMinor, $senderWallet['internalId']);
                    $stmtRefund->execute();
                    $stmtRefund->close();
                }
            }
            $stmtUpd = $conn->prepare("UPDATE transactions SET status = 'cancelled' WHERE transaction_uid = ? OR transaction_uid = ?");
            $stmtUpd->bind_param("ss", $senderTxUid, $recipientTxUid);
            $stmtUpd->execute();
            $stmtUpd->close();
            $newStatus = 'rejected';
        }

        $stmtFinal = $conn->prepare("UPDATE pending_transfers SET status = ?, decided_at = NOW(), admin_id = ? WHERE id = ?");
        $stmtFinal->bind_param("sii", $newStatus, $adminId, $pt['id']);
        $stmtFinal->execute();
        $stmtFinal->close();

        $conn->commit();

        return [
            'transferUid' => $pt['transfer_uid'],
            'status' => $newStatus,
        ];
    } catch (Exception $e) {
        $conn->rollback();
        throw $e;
    }
}
