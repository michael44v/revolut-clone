import { apiRequest } from './api';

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
      },
    });

    if (res?.success && res.data?.conversion) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Crypto conversion failed',
      data: null,
    };
  },

  async buyCrypto({ asset, amount, fromCurrency }) {
    const res = await apiRequest('/crypto/buy', {
      method: 'POST',
      body: { asset, amount, fromCurrency },
    });

    if (res?.success && res.data?.purchase) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Crypto purchase failed',
      data: null,
    };
  },

  async sendCrypto({ asset, amount, destinationType, destination, pin }) {
    const res = await apiRequest('/crypto/send', {
      method: 'POST',
      body: { asset, amount, destinationType, destination, pin: pin || '' },
    });

    if (res?.success && res.data?.send) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Crypto send failed',
      data: null,
    };
  },
};
