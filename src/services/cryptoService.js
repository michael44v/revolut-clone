import { apiRequest } from './api';

function makeIdempotencyKey(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Crypto holdings and conversion.
 *
 * GET  /api/v1/crypto
 * POST /api/v1/crypto/convert
 */

export const cryptoService = {
  async getHoldings() {
    const res = await apiRequest('/crypto');

    if (res?.success && Array.isArray(res.data?.holdings)) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Crypto holdings unavailable',
      data: { holdings: [], rates: {}, totalUsdValue: 0 },
    };
  },

  async convertToCash({ asset, amount, toCurrency, recipient, reference }) {
    const res = await apiRequest('/crypto/convert', {
      method: 'POST',
      body: {
        asset,
        amount,
        toCurrency,
        recipient: recipient || '',
        reference: reference || '',
        idempotencyKey: makeIdempotencyKey('conv'),
      },
    });

    if (res?.success && res.data?.conversion) {
      return res;
    }

    return {
      success: false,
      uncertain: Boolean(res?.uncertain),
      message: res?.message || 'Crypto conversion failed',
      data: null,
    };
  },

  async buyCrypto({ asset, amount, fromCurrency }) {
    const res = await apiRequest('/crypto/buy', {
      method: 'POST',
      body: { asset, amount, fromCurrency, idempotencyKey: makeIdempotencyKey('buy') },
    });

    if (res?.success && res.data?.purchase) {
      return res;
    }

    return {
      success: false,
      uncertain: Boolean(res?.uncertain),
      message: res?.message || 'Crypto purchase failed',
      data: null,
    };
  },

  /**
   * The deposit addresses every user sends to (GET /crypto/deposit/info).
   */
  async getDepositInfo() {
    const res = await apiRequest('/crypto/deposit/info');

    if (res?.success && Array.isArray(res.data?.addresses)) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Deposit addresses unavailable',
      data: { addresses: [] },
    };
  },

  /**
   * Send a deposit for admin review (POST /crypto/deposit/submit).
   */
  async submitDeposit({ asset, amount, txHash }) {
    const res = await apiRequest('/crypto/deposit/submit', {
      method: 'POST',
      body: { asset, amount, txHash },
    });

    if (res?.success && res.data?.deposit) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Could not send the deposit for review',
      data: null,
    };
  },

  /**
   * The user's own deposit requests (GET /crypto/deposit/list).
   */
  async listDeposits() {
    const res = await apiRequest('/crypto/deposit/list');

    if (res?.success && Array.isArray(res.data?.deposits)) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Deposit requests unavailable',
      data: { deposits: [] },
    };
  },

  async sendCrypto({ asset, amount, destinationType, destination, pin }) {
    const res = await apiRequest('/crypto/send', {
      method: 'POST',
      body: { asset, amount, destinationType, destination, pin: pin || '', idempotencyKey: makeIdempotencyKey('snd') },
    });

    if (res?.success && res.data?.send) {
      return res;
    }

    return {
      success: false,
      uncertain: Boolean(res?.uncertain),
      message: res?.message || 'Crypto send failed',
      data: null,
      needsPin: Boolean(res?.needsPin || res?.data?.needsPin),
    };
  },
};
