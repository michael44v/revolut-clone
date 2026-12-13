
import { apiRequest } from './api';
import { financialStore } from './financialStore';

// One key per transfer tap. If the first call times out after the server
// already moved the money, a retry with the same key returns the first
// transfer instead of paying twice.
function makeIdempotencyKey(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export const transactionService = {
  async getTransactions(limit = 20, category = '', search = '') {
    const params = new URLSearchParams();

    if (limit) params.append('limit', limit);
    if (category) params.append('category', category);
    if (search) params.append('search', search);

    const res = await apiRequest(
      `/transactions?${params.toString()}`
    );

    if (
      res?.success &&
      res?.data &&
      Array.isArray(res.data.transactions)
    ) {
      return {
        ...res,
        data: {
          ...res.data,
          transactions: res.data.transactions,
          totalCount:
            Number(res.data.totalCount) ||
            res.data.transactions.length,
        },
      };
    }

    // Local fallback
    const txs = financialStore.getTransactions(limit);
    const transactions = Array.isArray(txs) ? txs : [];

    return {
      success: true,
      message: 'Transactions retrieved from local store',
      data: {
        transactions,
        totalCount: transactions.length,
      },
    };
  },

  async getTransactionDetails(id) {
    const res = await apiRequest(
      `/transactions/details?id=${encodeURIComponent(id)}`
    );

    if (res?.success && res?.data) {
      return res;
    }

    const tx = financialStore.getTransaction(id);

    if (!tx) {
      return {
        success: false,
        message: 'Transaction not found',
        data: null,
      };
    }

    return {
      success: true,
      message: 'Transaction details found',
      data: tx,
    };
  },

  async createSimulatedTransfer({
    recipientName,
    amount,
    currency,
    reference,
    totpCode,
    pin,
  }) {
    const body = { recipientName, amount, currency, reference };
    if (totpCode) body.totpCode = totpCode;
    if (pin) body.pin = pin;
    if (!body.idempotencyKey) body.idempotencyKey = makeIdempotencyKey('trf');
    const res = await apiRequest('/transfers/send', {
      method: 'POST',
      body,
    });

    if (res?.success && res?.data) {
      // The server moved the money. The local mirror is only a cache, so a
      // failure there must never turn a good transfer into "failed".
      try {
        await financialStore.sendTransfer({
          recipientName,
          amount,
          currency,
          reference,
        });
      } catch (_e) {
        // Ignore: the balance refresh below shows the true server balance.
      }
      return res;
    }

    // Do not fall back to a local transfer: backend PIN/KYC/balance checks
    // must be enforced. Surface the server's response (or error) instead.
    return {
      success: false,
      message: res?.message || 'Transfer failed',
      data: null,
      uncertain: Boolean(res?.uncertain),
      needsPin: Boolean(res?.needsPin || res?.data?.needsPin),
      needsPinSetup: Boolean(res?.needsPinSetup || res?.data?.needsPinSetup),
    };
  },

  async createSimulatedRequest({
    fromName,
    amount,
    currency,
    note,
  }) {
    const res = await apiRequest('/transfers/request', {
      method: 'POST',
      body: { fromName, amount, currency, note },
    });

    if (res?.success && res?.data) {
      return res;
    }

    // Do not fall back to a local request: the payer must exist on the server
    // and the request has to be cancellable from the backend.
    return {
      success: false,
      message: res?.message || 'Payment request failed',
      data: null,
    };
  },

  async getIncomingRequests() {
    const res = await apiRequest('/transfers/requests/incoming');
    if (res?.success && Array.isArray(res?.data?.requests)) {
      return res;
    }
    return { success: false, message: res?.message || 'Failed to load requests', data: { requests: [] } };
  },

  async getOutgoingRequests() {
    const res = await apiRequest('/transfers/requests/outgoing');
    if (res?.success && Array.isArray(res?.data?.requests)) {
      return res;
    }
    return { success: false, message: res?.message || 'Failed to load requests', data: { requests: [] } };
  },

  async cancelRequest(requestUid) {
    const res = await apiRequest('/transfers/requests/cancel', {
      method: 'POST',
      body: { requestUid },
    });
    return res;
  },

  async acceptRequest({ requestUid, pin }) {
    const res = await apiRequest('/transfers/requests/accept', {
      method: 'POST',
      body: { requestUid, pin },
    });
    return res;
  },

  async declineRequest(requestUid) {
    const res = await apiRequest('/transfers/requests/decline', {
      method: 'POST',
      body: { requestUid },
    });
    return res;
  },
};
