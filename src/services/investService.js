import { apiRequest } from './api';

/**
 * Investing account and market watch.
 *
 * GET  /api/v1/invest/account
 * POST /api/v1/invest/deposit
 * POST /api/v1/invest/withdraw
 * GET  /api/v1/rates/all
 */

const EMPTY_ACCOUNT = {
  currency: 'USD',
  balance: 0,
  balanceMinor: 0,
  netDeposited: 0,
  netDepositedMinor: 0,
  unrealizedPnl: 0,
  realizedPnl: 0,
  totalPnl: 0,
  equity: 0,
  roiPercent: 0,
  openPositions: 0,
  openMargin: 0,
};

export const investService = {
  async getAccount() {
    const res = await apiRequest('/invest/account');
    if (res?.success && res.data?.account) {
      return res;
    }
    return {
      success: false,
      message: res?.message || 'Investing account unavailable',
      data: { account: { ...EMPTY_ACCOUNT } },
    };
  },

  async deposit({ currency, amount }) {
    const res = await apiRequest('/invest/deposit', {
      method: 'POST',
      body: { currency, amount },
    });
    return res;
  },

  async withdraw({ currency, amount, pin }) {
    const res = await apiRequest('/invest/withdraw', {
      method: 'POST',
      body: { currency, amount, pin: pin || '' },
    });
    return res;
  },

  async getMarketWatch() {
    const res = await apiRequest('/rates/all');
    if (res?.success && res.data) {
      return res;
    }
    return {
      success: false,
      message: res?.message || 'Live rates unavailable',
      data: { currencies: [], crypto: [], stocks: [] },
    };
  },
};
