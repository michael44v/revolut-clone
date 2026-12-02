import { apiRequest } from './api';

/**
 * Recent contacts, derived from the transaction ledger by the backend.
 *
 * GET /api/v1/contacts?limit=8
 */

export const contactService = {
  async getRecentContacts(limit = 8) {
    const res = await apiRequest(`/contacts?limit=${limit}`);

    if (res?.success && Array.isArray(res.data?.contacts)) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Recent contacts unavailable',
      data: { contacts: [], totalCount: 0 },
    };
  },
};
