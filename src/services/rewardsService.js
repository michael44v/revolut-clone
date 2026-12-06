import { apiRequest } from './api';

export const rewardsService = {
  async getBalance() {
    return await apiRequest('/rewards/balance');
  },
  async getHistory() {
    const res = await apiRequest('/rewards/history');
    if (res?.success && Array.isArray(res?.data?.history)) return res;
    return { success: false, message: res?.message || 'Failed', data: { history: [] } };
  },
  async redeem(points) {
    return await apiRequest('/rewards/redeem', { method: 'POST', body: { points } });
  },
  async getOffers() {
    const res = await apiRequest('/rewards/offers');
    if (res?.success && Array.isArray(res?.data?.offers)) return res;
    return { success: false, message: res?.message || 'Failed', data: { offers: [] } };
  },
};