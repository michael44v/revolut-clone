<?php
/**
 * AI support topics and the help catalog returned for each one.
 *
 * The app shows every topic as a button. When the user taps a topic the app
 * sends `topicId`, and the API answers with that topic's `options`, which the
 * app then shows as the next set of buttons (the catalog).
 */

/**
 * Topic id => label, description, detection keywords, reply and catalog options.
 *
 * @return array<string, array>
 */
function support_topics(): array
{
    static $topics = null;
    if ($topics !== null) {
        return $topics;
    }

    $topics = [
        'withdrawal' => [
            'label' => 'Withdrawal',
            'description' => 'Money out, bank details, limits',
            'keywords' => ['withdraw', 'cash out', 'payout', 'bank details', 'money out'],
            'reply' => 'I can help with your withdrawal. Pick the option that matches your issue.',
            'options' => [
                ['id' => 'wd_status', 'label' => 'Where is my withdrawal?', 'prompt' => 'Where is my withdrawal? It has not arrived yet.'],
                ['id' => 'wd_pending', 'label' => 'Withdrawal is pending', 'prompt' => 'My withdrawal is still pending.'],
                ['id' => 'wd_failed', 'label' => 'Withdrawal failed', 'prompt' => 'My withdrawal failed. Why did it fail?'],
                ['id' => 'wd_bank', 'label' => 'Wrong bank details', 'prompt' => 'I entered the wrong bank details for a withdrawal.'],
                ['id' => 'wd_limits', 'label' => 'Limits and fees', 'prompt' => 'What are the withdrawal limits and fees?'],
            ],
        ],
        'crypto' => [
            'label' => 'Crypto',
            'description' => 'Buy, sell, send and swap coins',
            'keywords' => ['crypto', 'bitcoin', 'btc', 'ethereum', 'eth', 'coin', 'wallet address', 'blockchain'],
            'reply' => 'I can help with crypto. Pick the option that matches your issue.',
            'options' => [
                ['id' => 'cy_not_credited', 'label' => 'Coins not credited', 'prompt' => 'I sent crypto to my wallet but the coins are not credited.'],
                ['id' => 'cy_pending', 'label' => 'Crypto is pending', 'prompt' => 'My crypto transaction is pending.'],
                ['id' => 'cy_send', 'label' => 'Send crypto to another wallet', 'prompt' => 'How do I send crypto to another wallet?'],
                ['id' => 'cy_swap', 'label' => 'Swap or convert coins', 'prompt' => 'How do I swap one coin for another?'],
                ['id' => 'cy_fees', 'label' => 'Crypto fees', 'prompt' => 'What fees do you charge on crypto trades?'],
            ],
        ],
        'pending_transactions' => [
            'label' => 'Pending transactions',
            'description' => 'Stuck payments and holds',
            'keywords' => ['pending', 'stuck', 'hold', 'processing', 'not completed', 'duplicate charge'],
            'reply' => 'I can help with pending transactions. Pick the option that matches your issue.',
            'options' => [
                ['id' => 'pt_stuck', 'label' => 'Transaction is stuck', 'prompt' => 'My transaction is stuck on pending.'],
                ['id' => 'pt_card', 'label' => 'Pending card payment', 'prompt' => 'I have a pending card payment.'],
                ['id' => 'pt_topup', 'label' => 'Top-up not credited', 'prompt' => 'I made a top-up but my balance did not change.'],
                ['id' => 'pt_duplicate', 'label' => 'Charged twice', 'prompt' => 'I was charged twice for the same transaction.'],
                ['id' => 'pt_cancel', 'label' => 'Cancel a pending item', 'prompt' => 'Can I cancel a pending transaction?'],
            ],
        ],
        'card' => [
            'label' => 'Card',
            'description' => 'Declined, frozen, lost or new card',
            'keywords' => ['card', 'declined', 'frozen', 'freeze', 'pin', 'lost card', 'stolen'],
            'reply' => 'I can help with your card. Pick the option that matches your issue.',
            'options' => [
                ['id' => 'cd_declined', 'label' => 'Card was declined', 'prompt' => 'My card was declined. Why?'],
                ['id' => 'cd_freeze', 'label' => 'Freeze or unfreeze card', 'prompt' => 'How do I freeze or unfreeze my card?'],
                ['id' => 'cd_lost', 'label' => 'Card lost or stolen', 'prompt' => 'My card is lost or stolen. What do I do?'],
                ['id' => 'cd_new', 'label' => 'Order a new card', 'prompt' => 'How do I order a new card?'],
                ['id' => 'cd_pin', 'label' => 'Change my PIN', 'prompt' => 'How do I change my card PIN?'],
            ],
        ],
        'transfers' => [
            'label' => 'Transfers',
            'description' => 'Send, request and receive money',
            'keywords' => ['transfer', 'send money', 'recipient', 'contact', 'request money', 'international'],
            'reply' => 'I can help with transfers. Pick the option that matches your issue.',
            'options' => [
                ['id' => 'tr_not_received', 'label' => 'Contact did not get the money', 'prompt' => 'I sent money but my contact did not receive it.'],
                ['id' => 'tr_wrong', 'label' => 'Wrong recipient', 'prompt' => 'I sent money to the wrong person.'],
                ['id' => 'tr_blocked', 'label' => 'Transfer is blocked', 'prompt' => 'My transfer is blocked. Why?'],
                ['id' => 'tr_request', 'label' => 'Money request not paid', 'prompt' => 'My money request was not paid.'],
                ['id' => 'tr_limits', 'label' => 'Transfer limits', 'prompt' => 'What are my transfer limits?'],
            ],
        ],
        'account' => [
            'label' => 'Account access',
            'description' => 'Login, verification, profile',
            'keywords' => ['login', 'log in', 'password', 'verification', 'verify', 'kyc', 'locked', 'email', 'phone number'],
            'reply' => 'I can help with account access. Pick the option that matches your issue.',
            'options' => [
                ['id' => 'ac_login', 'label' => 'I cannot log in', 'prompt' => 'I cannot log in to my account.'],
                ['id' => 'ac_kyc', 'label' => 'Verification is pending', 'prompt' => 'My verification is still pending.'],
                ['id' => 'ac_profile', 'label' => 'Change phone or email', 'prompt' => 'How do I change my phone number or email?'],
                ['id' => 'ac_locked', 'label' => 'Account is locked', 'prompt' => 'My account is locked.'],
                ['id' => 'ac_security', 'label' => 'Security and 2FA', 'prompt' => 'How do I turn on two-factor authentication?'],
            ],
        ],
        'other' => [
            'label' => 'Something else',
            'description' => 'Fees, statements, anything else',
            'keywords' => ['fee', 'fees', 'statement', 'charge', 'refund', 'other'],
            'reply' => 'Tell me more about your issue and I will guide you, or pick one of these options.',
            'options' => [
                ['id' => 'ot_fees', 'label' => 'Fees and charges', 'prompt' => 'Explain the fees and charges on my account.'],
                ['id' => 'ot_statement', 'label' => 'Statement or receipt', 'prompt' => 'How do I download a statement?'],
                ['id' => 'ot_refund', 'label' => 'Ask for a refund', 'prompt' => 'I want to ask for a refund on a charge.'],
                ['id' => 'ot_rewards', 'label' => 'Rewards and cashback', 'prompt' => 'How do rewards and cashback work?'],
            ],
        ],
    ];

    return $topics;
}

/**
 * One topic, or null when the id is unknown.
 */
function support_find_topic(string $topicId): ?array
{
    $topics = support_topics();
    return $topics[$topicId] ?? null;
}

/**
 * Guess the topic from free text. Returns null when nothing matches.
 */
function support_detect_topic(string $message): ?string
{
    $lower = strtolower($message);
    $best = null;
    $bestHits = 0;

    foreach (support_topics() as $id => $topic) {
        $hits = 0;
        foreach ($topic['keywords'] as $keyword) {
            if ($keyword !== '' && strpos($lower, $keyword) !== false) {
                $hits++;
            }
        }
        if ($hits > $bestHits) {
            $bestHits = $hits;
            $best = $id;
        }
    }

    return $best;
}

/**
 * Add the owning topic to every catalog option so the app can post it back.
 *
 * @param array<int, array> $options
 * @return array<int, array>
 */
function support_options_with_topic(array $options, string $topicId): array
{
    $out = [];
    foreach ($options as $option) {
        $out[] = [
            'id' => (string) $option['id'],
            'label' => (string) $option['label'],
            'prompt' => (string) $option['prompt'],
            'topic' => $topicId,
        ];
    }
    return $out;
}

/**
 * Buttons that list every topic. Used for the greeting and unknown messages.
 *
 * @return array<int, array>
 */
function support_topic_buttons(): array
{
    $out = [];
    foreach (support_topics() as $id => $topic) {
        $out[] = [
            'id' => 'topic_' . $id,
            'label' => $topic['label'],
            'prompt' => 'I need help with ' . strtolower($topic['label']) . '.',
            'topic' => $id,
        ];
    }
    return $out;
}

/**
 * Support number used when app_config has no real value yet.
 */
const SUPPORT_DEFAULT_PHONE = '+1 559 741 3428';

/**
 * Turn an empty or placeholder config value into the default support number.
 */
function support_contact_value(string $value): string
{
    $value = trim($value);
    if ($value === '' || stripos($value, 'to be added') !== false) {
        return SUPPORT_DEFAULT_PHONE;
    }
    return $value;
}

/**
 * Support phone and WhatsApp number from app_config.
 *
 * @return array{phone: string, whatsapp: string}
 */
function support_contact_details(mysqli $conn): array
{
    $details = ['phone' => '', 'whatsapp' => ''];
    $stmt = $conn->prepare(
        "SELECT config_key, config_value FROM app_config
         WHERE config_key IN ('SUPPORT_PHONE_NUMBER', 'SUPPORT_WHATSAPP_NUMBER')"
    );
    if (!$stmt) {
        return $details;
    }
    $stmt->execute();
    $res = $stmt->get_result();
    while ($row = $res->fetch_assoc()) {
        if ($row['config_key'] === 'SUPPORT_PHONE_NUMBER') {
            $details['phone'] = (string) $row['config_value'];
        } elseif ($row['config_key'] === 'SUPPORT_WHATSAPP_NUMBER') {
            $details['whatsapp'] = (string) $row['config_value'];
        }
    }
    $stmt->close();

    $details['phone'] = support_contact_value($details['phone']);
    $details['whatsapp'] = support_contact_value($details['whatsapp']);
    return $details;
}

/**
 * One sentence with the contact channels, for replies and escalations.
 */
function support_contact_line(array $details): string
{
    $phone = trim((string) ($details['phone'] ?? ''));
    $whatsapp = trim((string) ($details['whatsapp'] ?? ''));

    $parts = [];
    if ($phone !== '') {
        $parts[] = "call {$phone}";
    }
    if ($whatsapp !== '' && $whatsapp !== $phone) {
        $parts[] = "message {$whatsapp} on WhatsApp";
    } elseif ($whatsapp !== '') {
        $parts[] = 'message the same number on WhatsApp';
    }

    if (!$parts) {
        return '';
    }
    return 'If you need a person, ' . implode(' or ', $parts) . '.';
}
