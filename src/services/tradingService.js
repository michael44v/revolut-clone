import { apiRequest } from './api';

export const tradingService = {
  async getMarkets() {
    const res = await apiRequest('/trading/markets');
    if (res?.success && Array.isArray(res?.data?.markets)) return res;
    return { success: false, message: res?.message || 'Failed to load markets', data: { markets: [] } };
  },

  async getChart(symbol) {
    return await apiRequest('/trading/chart', { method: 'POST', body: { symbol } });
  },

  async updatePrice(symbol, price) {
    return await apiRequest('/trading/price', { method: 'POST', body: { symbol, price } });
  },

  async placeOrder({ symbol, side, orderType = 'market', leverage = 1, quantity, limitPrice, stopPrice, stopLoss, takeProfit, price, idempotencyKey }) {
    const body = { symbol, side, orderType, leverage, quantity };
    if (limitPrice != null) body.limitPrice = limitPrice;
    if (stopPrice != null) body.stopPrice = stopPrice;
    if (stopLoss != null) body.stopLoss = stopLoss;
    if (takeProfit != null) body.takeProfit = takeProfit;
    if (price != null) body.price = price;
    if (idempotencyKey) body.idempotencyKey = idempotencyKey;
    return await apiRequest('/trading/order', { method: 'POST', body });
  },

  async getPositions(status = 'open') {
    const res = await apiRequest('/trading/positions', { method: 'POST', body: { status } });
    if (res?.success && Array.isArray(res?.data?.positions)) return res;
    // fallback GET-style via query not supported; try GET
    return res;
  },

  async closePosition(positionUid, price) {
    const body = { positionUid };
    if (price != null) body.price = price;
    return await apiRequest('/trading/position/close', { method: 'POST', body });
  },

  async updatePosition(positionUid, stopLoss, takeProfit) {
    const body = { positionUid };
    if (stopLoss != null) body.stopLoss = stopLoss;
    if (takeProfit != null) body.takeProfit = takeProfit;
    return await apiRequest('/trading/position/update', { method: 'POST', body });
  },

  async getHistory(filters = {}) {
    const res = await apiRequest('/trading/history', { method: 'POST', body: filters });
    if (res?.success && Array.isArray(res?.data?.trades)) return res;
    return { success: false, message: res?.message || 'Failed to load history', data: { trades: [] } };
  },
};
