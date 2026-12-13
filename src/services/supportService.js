import { apiRequest } from './api';

export const supportService = {
  async createChat() {
    return await apiRequest('/support/chat/create', { method: 'POST' });
  },
  async sendMessage(chatUid, message, topicId) {
    return await apiRequest('/support/chat/message', {
      method: 'POST',
      body: topicId ? { chatUid, message, topicId } : { chatUid, message },
    });
  },
  async getHistory(chatUid, afterId = 0) {
    return await apiRequest('/support/chat/history', {
      method: 'POST',
      body: afterId > 0 ? { chatUid, afterId } : { chatUid },
    });
  },
  async requestLiveAgent(chatUid) {
    return await apiRequest('/support/chat/live-agent', { method: 'POST', body: { chatUid } });
  },
  async listChats() {
    return await apiRequest('/support/chat/list');
  },
  async getTopics() {
    return await apiRequest('/support/topics');
  },
  async getPhone() {
    return await apiRequest('/support/phone');
  },
};
