// Builds the data shown on the shareable receipt screen for transactions,
// crypto deposits and payment requests.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const FIAT = ['USD', 'GBP', 'EUR', 'CAD'];

function parseDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function timeOfDay(date) {
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${suffix}`;
}

export function formatRelativeTime(value) {
  const date = parseDate(value);
  if (!date) return 'Just now';
  const diff = Date.now() - date.getTime();
  if (diff < 60000) return 'Moments ago';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} hr ago`;
  if (diff < 172800000) return 'Yesterday';
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function formatEventTime(value) {
  const date = parseDate(value);
  if (!date) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return `Today, ${timeOfDay(date)}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return `Yesterday, ${timeOfDay(date)}`;
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}, ${timeOfDay(date)}`;
}

function formatMoney(amount) {
  return Number(Math.abs(Number(amount) || 0)).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatUnits(value) {
  const n = Number(value) || 0;
  if (n === 0) return '0';
  const fixed = n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
  return fixed;
}

function initialsOf(name) {
  const words = String(name || '')
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'RV';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function makeReceiptId(seed) {
  const clean = String(seed || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const tail = (clean.slice(-8) || String(Date.now()).slice(-8)).padStart(8, '0');
  return `RCPT-${tail}`;
}

function normalizeStatus(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'completed' || value === 'approved') return 'completed';
  if (value === 'pending') return 'pending';
  if (value === 'rejected') return 'rejected';
  if (value === 'cancelled' || value === 'canceled' || value === 'failed') return 'cancelled';
  return value || 'completed';
}

function timeline(items) {
  return items.map((item) => ({
    title: item[0],
    time: item[1] || '',
    state: item[3] || item[2] || 'done',
  }));
}

function parseNameFromTitle(title, keyword) {
  const match = String(title || '').match(new RegExp(`${keyword}\\s+(.+)$`, 'i'));
  return match ? match[1].trim() : '';
}

function kindOfTransaction(tx) {
  const category = String(tx?.category || '');
  const title = String(tx?.title || '');
  if (category === 'Transfer' || category === 'Request') return category === 'Transfer' ? 'Transfer' : 'Payment request';
  if (category === 'Deposit') return 'Deposit';
  if (category === 'Crypto') return 'Crypto';
  if (/deposit|funds deposited/i.test(title)) return 'Deposit';
  return category || 'Transaction';
}

export function buildTransactionReceipt(tx, user) {
  if (!tx) return null;
  const kind = kindOfTransaction(tx);
  const status = normalizeStatus(tx.status);
  const isFiatSymbol = FIAT.includes(String(tx.currency || '').toUpperCase());
  const isCrypto = kind === 'Crypto';

  let sign = Number(tx.amount) < 0 ? '-' : '+';
  let amountText;

  // Crypto sends store units in amount_minor; the readable coin amount is in
  // the subtitle (for example "0.00500000 BTC → @alex").
  const cryptoSubtitle =
    isCrypto && !isFiatSymbol
      ? String(tx.subtitle || '').match(/^([\d.]+)\s+([A-Z0-9]+)/)
      : null;
  const cryptoTransfer = cryptoSubtitle && /^(Sent|Received)\b/i.test(String(tx.title || ''));

  if (cryptoTransfer) {
    if (/^Received\b/i.test(String(tx.title || ''))) sign = '+';
    else sign = '-';
    amountText = `${sign}${formatUnits(cryptoSubtitle[1])} ${cryptoSubtitle[2]}`;
  } else {
    amountText = `${sign}${tx.symbol || ''}${formatMoney(tx.amount)}`;
  }

  let name = tx.counterparty || '';
  if (!name && kind === 'Transfer') name = parseNameFromTitle(tx.title, '(?:to|from)');
  if (!name && kind === 'Payment request') name = parseNameFromTitle(tx.title, 'to');
  if (!name) name = user?.name || tx.subtitle || 'Revolut';
  name = String(name).replace(/^@/, '');

  const when = tx.timestamp || tx.createdAt;
  const eventTime = formatEventTime(when);
  const createdAt = tx.timestamp || tx.createdAt || new Date().toISOString();

  let statusTitle;
  let steps;

  if (kind === 'Transfer') {
    if (status === 'completed') {
      statusTitle = 'Transfer completed';
      steps = [
        ['Verified by Revolut', eventTime, 'done'],
        ['Sent to recipient', eventTime, 'done'],
        ['Received by recipient', eventTime, 'done'],
      ];
    } else if (status === 'pending') {
      statusTitle = 'Transfer pending';
      steps = [
        ['Transfer submitted', eventTime, 'done'],
        ['Awaiting admin approval', '', 'current'],
        ['Funds released to recipient', '', 'upcoming'],
      ];
    } else if (status === 'rejected') {
      statusTitle = 'Transfer declined';
      steps = [
        ['Transfer submitted', eventTime, 'done'],
        ['Declined by admin', '', 'failed'],
        ['Refunded to sender', '', 'done'],
      ];
    } else if (status === 'cancelled') {
      statusTitle = 'Transfer declined';
      steps = [
        ['Transfer submitted', eventTime, 'done'],
        ['Declined by admin', '', 'failed'],
        ['Refunded to sender', '', 'done'],
      ];
    } else {
      statusTitle = `Transfer ${status}`;
      steps = [['Transfer submitted', eventTime, 'done']];
    }
  } else if (kind === 'Deposit') {
    if (status === 'completed') {
      statusTitle = 'Deposit completed';
      steps = [
        ['Verified by Revolut', eventTime, 'done'],
        ['Funds added to your account', eventTime, 'done'],
        ['Available in your wallet', eventTime, 'done'],
      ];
    } else if (status === 'pending') {
      statusTitle = 'Deposit pending';
      steps = [
        ['Deposit submitted', eventTime, 'done'],
        ['Awaiting approval', '', 'current'],
        ['Credited to your wallet', '', 'upcoming'],
      ];
    } else {
      statusTitle = `Deposit ${status}`;
      steps = [
        ['Deposit submitted', eventTime, 'done'],
        ['Declined', '', 'failed'],
      ];
    }
  } else if (kind === 'Payment request') {
    statusTitle = status === 'completed' ? 'Payment received' : 'Payment request pending';
    steps =
      status === 'completed'
        ? [
            ['Payment request sent', eventTime, 'done'],
            ['Payer approved', eventTime, 'done'],
            ['Payment received', eventTime, 'done'],
          ]
        : [
            ['Payment request sent', eventTime, 'done'],
            ['Waiting for payer to approve', '', 'current'],
            ['Payment received', '', 'upcoming'],
          ];
  } else if (isCrypto) {
    if (status === 'completed') {
      statusTitle = 'Crypto completed';
      steps = [
        ['Verified by Revolut', eventTime, 'done'],
        ['Processed on your account', eventTime, 'done'],
        ['Completed', eventTime, 'done'],
      ];
    } else if (status === 'pending') {
      statusTitle = 'Crypto pending approval';
      steps = [
        ['Crypto transfer submitted', eventTime, 'done'],
        ['Awaiting admin approval', '', 'current'],
        ['Credited to recipient', '', 'upcoming'],
      ];
    } else {
      statusTitle = 'Crypto transfer declined';
      steps = [
        ['Crypto transfer submitted', eventTime, 'done'],
        ['Declined by admin', '', 'failed'],
        ['Refunded to sender', '', 'done'],
      ];
    }
  } else {
    statusTitle = status === 'completed' ? `${kind} completed` : `${kind} ${status}`;
    steps = [
      ['Verified by Revolut', eventTime, 'done'],
      ['Processed', eventTime, status === 'completed' ? 'done' : 'current'],
    ];
  }

  return {
    kind,
    status,
    statusTitle,
    receiptId: makeReceiptId(tx.id || tx.reference),
    reference: String(tx.reference || tx.id || '').toUpperCase(),
    name,
    initials: initialsOf(name),
    amountText,
    timeLabel: formatRelativeTime(when),
    createdAt,
    timeline: timeline(steps),
  };
}

export function buildCryptoDepositReceipt(deposit, user) {
  if (!deposit) return null;
  const status = normalizeStatus(deposit.status);
  const asset = String(deposit.asset || 'Crypto').toUpperCase();
  const name = String(user?.name || `${asset} deposit`);
  const eventTime = formatEventTime(deposit.createdAt);
  const reviewedTime = deposit.reviewedAt ? formatEventTime(deposit.reviewedAt) : eventTime;

  let statusTitle;
  let steps;
  if (status === 'completed') {
    statusTitle = 'Crypto deposit approved';
    steps = [
      ['Deposit submitted', eventTime, 'done'],
      ['Approved by admin', reviewedTime, 'done'],
      ['Credited to your wallet', reviewedTime, 'done'],
    ];
  } else if (status === 'pending') {
    statusTitle = 'Crypto deposit pending';
    steps = [
      ['Deposit submitted', eventTime, 'done'],
      ['Awaiting admin review', '', 'current'],
      ['Credited to your wallet', '', 'upcoming'],
    ];
  } else {
    statusTitle = 'Crypto deposit declined';
    steps = [
      ['Deposit submitted', eventTime, 'done'],
      ['Declined by admin', reviewedTime, 'failed'],
    ];
  }

  return {
    kind: `Crypto · ${asset}`,
    status,
    statusTitle,
    receiptId: makeReceiptId(deposit.id || deposit.txHash),
    reference: String(deposit.txHash || deposit.id || '').toUpperCase(),
    name,
    initials: initialsOf(name),
    amountText: `+$${formatMoney(deposit.amount)}`,
    timeLabel: formatRelativeTime(deposit.createdAt),
    createdAt: deposit.createdAt || new Date().toISOString(),
    timeline: timeline(steps),
  };
}

export function buildRequestReceipt(request, direction, user) {
  if (!request) return null;
  const outgoing = direction !== 'incoming';
  const name = String(
    (outgoing ? request.payerName || request.payerTag : request.requesterName || request.requesterTag) ||
      user?.name ||
      'Revolut'
  ).replace(/^@/, '');
  const eventTime = formatEventTime(request.createdAt);
  const symbol = request.symbol || '';

  return {
    kind: 'Payment request',
    status: 'pending',
    statusTitle: outgoing ? 'Payment request sent' : 'Payment request received',
    receiptId: makeReceiptId(request.requestUid),
    reference: String(request.note || request.requestUid || '').toUpperCase(),
    name,
    initials: initialsOf(name),
    amountText: `${outgoing ? '+' : '-'}${symbol}${formatMoney(request.amount)}`,
    timeLabel: formatRelativeTime(request.createdAt),
    createdAt: request.createdAt || new Date().toISOString(),
    timeline: timeline(
      outgoing
        ? [
            ['Payment request sent', eventTime, 'done'],
            ['Waiting for payer to approve', '', 'current'],
            ['Payment received', '', 'upcoming'],
          ]
        : [
            ['Payment request received', eventTime, 'done'],
            ['Waiting for your approval', '', 'current'],
            ['Payment sent', '', 'upcoming'],
          ]
    ),
  };
}

export function buildReceiptMessage(receipt) {
  if (!receipt) return '';
  const lines = [
    `${receipt.statusTitle} · Revolut`,
    `Receipt ID: ${receipt.receiptId}`,
    `Name: ${receipt.name}`,
    `Amount: ${receipt.amountText}`,
    `Reference: ${receipt.reference}`,
    `Status: ${String(receipt.status || '').toUpperCase()}`,
  ];
  if (receipt.timeLabel) lines.push(`Time: ${receipt.timeLabel}`);
  return lines.join('\n');
}
