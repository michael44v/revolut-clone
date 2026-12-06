import { apiRequest } from './api';

export const travelService = {
  async searchHotels({ city, checkIn, checkOut, guests }) {
    const res = await apiRequest('/travel/hotels/search', { method: 'POST', body: { city, checkIn, checkOut, guests } });
    if (res?.success && Array.isArray(res?.data?.hotels)) return res;
    return { success: false, message: res?.message || 'Failed', data: { hotels: [] } };
  },
  async bookHotel(payload) {
    return await apiRequest('/travel/hotels/book', { method: 'POST', body: payload });
  },
  async getHotelBookings() {
    const res = await apiRequest('/travel/hotels/list');
    if (res?.success && Array.isArray(res?.data?.bookings)) return res;
    return { success: false, message: res?.message || 'Failed', data: { bookings: [] } };
  },
  async browseEsims(region) {
    const res = await apiRequest('/travel/esims/browse', { method: 'POST', body: { region } });
    if (res?.success && Array.isArray(res?.data?.plans)) return res;
    return { success: false, message: res?.message || 'Failed', data: { plans: [] } };
  },
  async purchaseEsim(payload) {
    return await apiRequest('/travel/esims/purchase', { method: 'POST', body: payload });
  },
  async getEsims() {
    const res = await apiRequest('/travel/esims/list');
    if (res?.success && Array.isArray(res?.data?.esims)) return res;
    return { success: false, message: res?.message || 'Failed', data: { esims: [] } };
  },
  async searchLounges(airport) {
    const res = await apiRequest('/travel/lounges/search', { method: 'POST', body: { airport } });
    if (res?.success && Array.isArray(res?.data?.lounges)) return res;
    return { success: false, message: res?.message || 'Failed', data: { lounges: [] } };
  },
  async purchaseLounge(payload) {
    return await apiRequest('/travel/lounges/purchase', { method: 'POST', body: payload });
  },
  async getLounges() {
    const res = await apiRequest('/travel/lounges/list');
    if (res?.success && Array.isArray(res?.data?.passes)) return res;
    return { success: false, message: res?.message || 'Failed', data: { passes: [] } };
  },
  async insuranceEligibility() {
    return await apiRequest('/travel/insurance/eligibility');
  },
  async purchaseInsurance(payload) {
    return await apiRequest('/travel/insurance/purchase', { method: 'POST', body: payload });
  },
  async getInsurance() {
    const res = await apiRequest('/travel/insurance/list');
    if (res?.success && Array.isArray(res?.data?.policies)) return res;
    return { success: false, message: res?.message || 'Failed', data: { policies: [] } };
  },
  async getTravelSpend() {
    const res = await apiRequest('/travel/spend');
    if (res?.success && Array.isArray(res?.data?.summary)) return res;
    return { success: false, message: res?.message || 'Failed', data: { summary: [] } };
  },
};
