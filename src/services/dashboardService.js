import { apiRequest } from './api';
import { financialStore, EXCHANGE_RATES_TO_USD } from './financialStore';

/**
 * Cards, notifications, analytics and rates.
 *
 * GET  /api/v1/cards
 * POST /api/v1/cards/create
 * POST /api/v1/cards/update_status
 * GET  /api/v1/notifications
 * POST /api/v1/notifications/mark_all_read
 * GET  /api/v1/analytics/dashboard
 * GET  /api/v1/exchange/rates
 */

const CATEGORY_COLORS = ['#635BFF', '#F59E0B', '#0EA5E9', '#10B981', '#EC4899'];

function round2(value) {
  return Math.round(value * 100) / 100;
}

function toUsd(amount, currency) {
  const rate = EXCHANGE_RATES_TO_USD[currency] || 1;
  return Math.abs(Number(amount) || 0) * rate;
}

function dayKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Month-to-date analytics from the local ledger. Used when the backend does not
 * (yet) return ledger-derived figures, so the dashboard never shows sample data.
 */
function summarizeLedger() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const transactions = (financialStore.getTransactions(500) || []).filter(
    (tx) => tx.status === 'completed'
  );

  let totalSpent = 0;
  let totalIncome = 0;
  const categoryTotals = {};

  for (const tx of transactions) {
    const date = new Date(tx.timestamp);
    if (Number.isNaN(date.getTime()) || date < monthStart || date > now) continue;

    const amount = Number(tx.amount) || 0;
    if (amount < 0) {
      const usd = toUsd(amount, tx.currency);
      totalSpent += usd;
      const category = tx.category || 'General';
      categoryTotals[category] = (categoryTotals[category] || 0) + usd;
    } else if (amount > 0) {
      totalIncome += toUsd(amount, tx.currency);
    }
  }

  const categories = Object.entries(categoryTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, amount], index) => ({
      name,
      amount: round2(amount),
      percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0,
      color: CATEGORY_COLORS[index % CATEGORY_COLORS.length],
    }));

  const trend = [];
  const trendIndex = {};
  for (let i = 6; i >= 0; i -= 1) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - i);

    const key = dayKey(date);
    trendIndex[key] = trend.length;
    trend.push({
      day: date.toLocaleDateString('en-US', { weekday: 'short' }),
      date: key,
      amount: 0,
    });
  }

  for (const tx of transactions) {
    if ((Number(tx.amount) || 0) >= 0) continue;
    const date = new Date(tx.timestamp);
    if (Number.isNaN(date.getTime())) continue;

    const index = trendIndex[dayKey(date)];
    if (index === undefined) continue;
    trend[index].amount += toUsd(tx.amount, tx.currency);
  }

  return {
    totalSpent: round2(totalSpent),
    totalIncome: round2(totalIncome),
    currency: 'USD',
    symbol: '$',
    categories,
    weeklyTrends: trend.map((entry) => ({ ...entry, amount: round2(entry.amount) })),
    computedFromLedger: true,
    asOf: new Date().toISOString(),
  };
}

export const cardService = {
  async createCard() {
    return apiRequest('/cards/create', { method: 'POST', body: {} });
  },

  async getCards() {
    const res = await apiRequest('/cards');

    if (!res?.success) {
      throw new Error(res?.message || 'Failed to fetch cards');
    }

    const cardList = Array.isArray(res.data)
      ? res.data
      : Array.isArray(res.data?.cards)
        ? res.data.cards
        : null;

    if (!cardList) {
      throw new Error('Invalid cards response from backend');
    }

    return {
      ...res,
      data: cardList,
    };
  },

  async deleteCard(cardId) {
    return await apiRequest('/cards/delete', { method: 'POST', body: { cardId } });
  },

  async toggleFreeze(cardId) {
    try {
      const res = await apiRequest('/cards/update_status', {
        method: 'POST',
        body: { cardId },
      });

      if (res?.success) {
        await financialStore.toggleCardFreeze(cardId);
        return res;
      }
    } catch (error) {
      console.error('toggleFreeze API error:', error);
    }

    const card = await financialStore.toggleCardFreeze(cardId);

    return {
      success: true,
      message: card?.isFrozen
        ? 'Card frozen successfully'
        : 'Card unfrozen successfully',
      data: card,
    };
  },
};

export const notificationService = {
  async getNotifications() {
    const res = await apiRequest('/notifications');
    if (res && res.success && res.data) {
      return res;
    }
    const notifs = financialStore.getNotifications();
    return {
      success: true,
      message: 'Notifications retrieved',
      data: {
        notifications: notifs,
        unreadCount: notifs.filter((n) => !n.read).length,
      },
    };
  },

  async markAllAsRead() {
    const res = await apiRequest('/notifications/mark_all_read', { method: 'POST' });
    if (res && res.success && res.data) {
      await financialStore.markAllNotificationsRead();
      return res;
    }

    const notifs = await financialStore.markAllNotificationsRead();
    return {
      success: true,
      message: 'All notifications marked as read',
      data: {
        notifications: notifs,
        unreadCount: 0,
      },
    };
  },
};

export const savingsService = {
  async getPockets() {
    let stored = [];
    try {
      const raw = await (await import('../utils/storage')).storage.getItem('savings_pockets');
      if (raw) stored = JSON.parse(raw);
    } catch (_e) {}
    const seed = [
      {
        id: 'pck_01',
        name: 'Tokyo Trip ✈️',
        targetAmount: 4000,
        currentAmount: 2650,
        currency: 'USD',
        symbol: '$',
        targetDate: 'Dec 2025',
        color: '#635BFF',
        type: 'flexible',
      },
      {
        id: 'pck_02',
        name: 'Emergency Rainy Day ☔️',
        targetAmount: 10000,
        currentAmount: 7800,
        currency: 'USD',
        symbol: '$',
        targetDate: 'Ongoing',
        color: '#16A36A',
        type: 'fixed',
      },
    ];
    const merged = stored.length ? stored : seed;
    return { success: true, message: 'Savings pockets retrieved', data: merged };
  },

  async createPocket({ name, targetAmount, currency, type, color }) {
    const pockets = (await this.getPockets()).data || [];
    const symbol = currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : currency === 'CAD' ? 'C$' : '$';
    const newPocket = {
      id: 'pck_' + Date.now(),
      name: name || 'New Plan',
      targetAmount: Number(targetAmount) || 0,
      currentAmount: 0,
      currency,
      symbol,
      targetDate: type === 'fixed' ? 'Fixed term' : 'Flexible',
      color: color || '#635BFF',
      type: type || 'flexible',
      createdAt: new Date().toISOString(),
    };
    pockets.push(newPocket);
    try {
      const { storage } = await import('../utils/storage');
      await storage.setItem('savings_pockets', JSON.stringify(pockets));
    } catch (_e) {}
    return { success: true, message: 'Savings plan created', data: newPocket };
  },
};

export const analyticsService = {
  async getMonthlySummary() {
    const res = await apiRequest('/analytics/dashboard');

    // Trust the backend only when it declares the figures come from the ledger.
    if (res?.success && res.data?.computedFromLedger === true) {
      return res;
    }

    return {
      success: true,
      message: 'Analytics computed from the transaction ledger',
      data: summarizeLedger(),
    };
  },
};

export const exchangeRateService = {
  async getLiveRates() {
    const res = await apiRequest('/exchange/rates');
    const rates = Array.isArray(res?.data) ? res.data : res?.data?.rates;

    if (res?.success && Array.isArray(rates)) {
      return { ...res, data: rates };
    }

    return {
      success: true,
      message: 'Simulated rates retrieved',
      data: [
        { pair: 'EUR/USD', rate: 1.0824, change: '+0.15%', isUp: true },
        { pair: 'GBP/USD', rate: 1.2915, change: '+0.32%', isUp: true },
        { pair: 'BTC/USD', rate: 94250.0, change: '+2.85%', isUp: true },
      ],
    };
  },
};
