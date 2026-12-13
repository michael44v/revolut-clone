<?php
/**
 * Procedural Notification functions
 */

require_once __DIR__ . '/../config/database.php';

function create_notification(int $userId, string $type, string $title, string $message, string $icon = 'Bell', array $extraData = []): string {
    $conn = get_db_connection();
    $notifUid = 'notif_' . time() . '_' . bin2hex(random_bytes(3));

    $stmt = $conn->prepare("INSERT INTO notifications (notification_uid, user_id, type, title, message, icon, is_read) VALUES (?, ?, ?, ?, ?, ?, 0)");
    $stmt->bind_param("sissss", $notifUid, $userId, $type, $title, $message, $icon);
    $stmt->execute();
    $stmt->close();

    // Best-effort push delivery via Expo Push API
    try {
        $stmtT = $conn->prepare("SELECT token FROM device_tokens WHERE user_id = ?");
        $stmtT->bind_param("i", $userId);
        $stmtT->execute();
        $resT = $stmtT->get_result();
        $tokens = [];
        while ($row = $resT->fetch_assoc()) {
            $tokens[] = $row['token'];
        }
        $stmtT->close();

        $payload = [];
        if (!empty($tokens)) {
            foreach ($tokens as $t) {
                if (strpos($t, 'ExponentPushToken') !== 0 && strpos($t, 'ExpoPushToken') !== 0) {
                    continue;
                }
                $payload[] = [
                    'to' => $t,
                    'title' => $title,
                    'body' => $message,
                    'data' => array_merge(['type' => $type, 'notificationUid' => $notifUid], $extraData),
                    'sound' => 'default',
                    'channelId' => 'default',
                    'priority' => 'high',
                    'ttl' => 3600,
                ];
            }

            // The Expo push endpoint is a blocking HTTP call (several seconds on
            // a slow link). Defer it until after the JSON response has been
            // flushed, so a buy/send request does not sit in the PHP worker long
            // enough for the host to hit its resource limit (508).
            if (!empty($payload)) {
            $pushBody = json_encode($payload);
            register_shutdown_function(static function () use ($pushBody): void {
                if (!function_exists('curl_init')) {
                    return;
                }
                $ch = curl_init('https://exp.host/--/api/v2/push/send');
                curl_setopt($ch, CURLOPT_POST, true);
                curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json', 'Accept: application/json']);
                curl_setopt($ch, CURLOPT_POSTFIELDS, $pushBody);
                curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
                curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
                curl_setopt($ch, CURLOPT_TIMEOUT, 10);
                @curl_exec($ch);
                curl_close($ch);
            });
            }
        }
    } catch (Throwable $e) {
        // Never fail the request because push delivery failed
    }

    return $notifUid;
}

function get_user_notifications(int $userId, int $limit = 30): array {
    $conn = get_db_connection();
    $stmt = $conn->prepare("SELECT notification_uid as id, type, title, message, icon, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ?");
    $stmt->bind_param("ii", $userId, $limit);
    $stmt->execute();
    $res = $stmt->get_result();

    $notifs = [];
    $unreadCount = 0;

    while ($row = $res->fetch_assoc()) {
        $isRead = (bool) $row['is_read'];
        if (!$isRead) $unreadCount++;

        $timeDiff = time() - strtotime($row['created_at']);
        if ($timeDiff < 60) {
            $timeStr = 'Just now';
        } elseif ($timeDiff < 3600) {
            $timeStr = round($timeDiff / 60) . 'm ago';
        } elseif ($timeDiff < 86400) {
            $timeStr = round($timeDiff / 3600) . 'h ago';
        } else {
            $timeStr = date('M j', strtotime($row['created_at']));
        }

        $notifs[] = [
            'id' => $row['id'],
            'type' => $row['type'],
            'title' => $row['title'],
            'message' => $row['message'],
            'icon' => $row['icon'],
            'read' => $isRead,
            'time' => $timeStr,
            'createdAt' => $row['created_at']
        ];
    }
    $stmt->close();

    return [
        'notifications' => $notifs,
        'unreadCount' => $unreadCount
    ];
}
