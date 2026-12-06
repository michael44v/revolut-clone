import { apiRequest } from './api';

export const supportService = {
  async createChat() {
    return await apiRequest('/support/chat/create', { method: 'POST' });
  },
  async sendMessage(chatUid, message) {
    return await apiRequest('/support/chat/message', { method: 'POST', body: { chatUid, message } });
  },
  async getHistory(chatUid) {
    return await apiRequest('/support/chat/history', { method: 'POST', body: { chatUid } });
  },
  async getPhone() {
    return await apiRequest('/support/phone');
  },
};