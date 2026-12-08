import { apiRequest, API_BASE_URL } from './api';
import { financialStore } from './financialStore';

export function normalizeAvatarUrl(url) {
  if (!url) return null;
  if (/^(https?:\/\/|data:|file:)/i.test(url)) return url;
  let path = String(url).trim();
  if (!path.startsWith('/')) path = `/${path}`;
  try {
    return `${new URL(API_BASE_URL).origin}${path}`;
  } catch (_e) {
    return path;
  }
}

/**
 * Authentication service
 * Communicates strictly with PHP backend endpoints:
 * POST /api/v1/auth/login
 * POST /api/v1/auth/register
 * POST /api/v1/auth/logout
 * GET  /api/v1/auth/me
 */

export const authService = {
  async login(identifier, password, totpCode = '') {
    // The sign-in field takes an email or a phone number; the backend decides
    // from the identifier itself.
    const trimmed = String(identifier || '').trim();
    const body = { identifier: trimmed, password };
    if (trimmed.includes('@')) body.email = trimmed;
    else body.phone = trimmed;
    if (totpCode) body.totpCode = totpCode;
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body,
    });

    if (res && res.success && res.data) {
      // Synchronize local financial store with authenticated user ID
      await financialStore.init(res.data.user.id);
      return res;
    }

    // Do NOT create synthetic sessions for unauthenticated users.
    // Return the actual error message from the backend or network failure.
    return {
      success: false,
      message: res?.message || 'Invalid email or password credentials',
      data: res?.data || null,
    };
  },

  async loginAsDemo() {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: 'alex.rivera@example.com', password: 'demo123' },
    });

    if (res && res.success && res.data) {
      await financialStore.init(res.data.user.id);
      return res;
    }

    // If backend is unreachable, fallback to the seeded demo store
    if (res?.isNetworkError) {
      await financialStore.init('usr_demo_1001');
      return {
        success: true,
        message: 'Logged in as Demo User (Offline Mode)',
        data: {
          user: {
            id: 'usr_demo_1001',
            name: 'Alex Rivera',
            email: 'alex.rivera@example.com',
            avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
            tag: '@alexrivera',
            kycStatus: 'verified',
            tier: 'Metal Premium',
            isDemo: true,
          },
          token: `sim_jwt_token_demo_${Date.now()}`,
        },
      };
    }

    return {
      success: false,
      message: res?.message || 'Failed to authenticate demo account',
      data: null,
    };
  },

  async register(name, identifier, password) {
    // Sign-up accepts an email or a phone number, the same way sign-in does.
    const trimmed = String(identifier || '').trim();
    const body = { name, password };
    if (trimmed.includes('@')) body.email = trimmed;
    else body.phone = trimmed;

    const res = await apiRequest('/auth/register', {
      method: 'POST',
      body,
    });

    if (res && res.success && res.data) {
      await financialStore.init(res.data.user.id);
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Failed to register account',
      data: null,
    };
  },

  /**
   * Google Sign-In
   *   GET  /auth/google/url      -> { url, redirectUri, expiresIn }
   *   GET  /auth/google/callback -> redirects to the app with ?google_token=
   *   POST /auth/google/session  -> { user, token, refreshToken }
   */
  async getGoogleAuthUrl(redirectUri) {
    const endpoint = redirectUri
      ? `/auth/google/url?redirect=${encodeURIComponent(redirectUri)}`
      : '/auth/google/url';
    const res = await apiRequest(endpoint, { method: 'GET' });
    if (res?.success && res.data?.url) {
      return { success: true, url: res.data.url, redirectUri: res.data.redirectUri };
    }
    return {
      success: false,
      configured: res?.data?.configured !== false,
      message: res?.message || 'Google sign-in is unavailable right now',
    };
  },

  async googleStatus() {
    const res = await apiRequest('/auth/google/status', { method: 'GET' });
    return { configured: Boolean(res?.data?.configured) };
  },

  async loginWithGoogleToken(handoffToken) {
    const res = await apiRequest('/auth/google/session', {
      method: 'POST',
      body: { token: handoffToken },
    });

    if (res && res.success && res.data) {
      await financialStore.init(res.data.user.id);
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Google sign-in failed. Please try again.',
      data: null,
    };
  },

  async logout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (_e) {
      // Ignore
    }
    return {
      success: true,
      message: 'Logged out successfully',
      data: null,
    };
  },

  async getCurrentUser() {
    return await apiRequest('/auth/me');
  },

  async get2faStatus() {
    return await apiRequest('/auth/2fa/status');
  },

  async setup2fa() {
    return await apiRequest('/auth/2fa/setup', { method: 'POST' });
  },

  async verify2fa(code) {
    return await apiRequest('/auth/2fa/verify', { method: 'POST', body: { code } });
  },

  async disable2fa(code) {
    return await apiRequest('/auth/2fa/disable', { method: 'POST', body: { code } });
  },

  async updateAvatar(imageBase64OrUrl) {
    const isBase64 = imageBase64OrUrl.startsWith('data:') || imageBase64OrUrl.length > 500;
    const body = isBase64 ? { imageBase64: imageBase64OrUrl } : { avatarUrl: imageBase64OrUrl };

    const res = await apiRequest('/users/update_avatar', {
      method: 'POST',
      body,
    });

    if (res && res.success && res.data) {
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Failed to update avatar',
      data: null,
    };
  },
};
