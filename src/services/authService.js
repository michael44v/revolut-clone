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
 * POST /api/v1/auth/otp/send | /auth/otp/verify | /auth/otp/login-complete
 * POST /api/v1/auth/logout
 * GET  /api/v1/auth/me
 */

export const authService = {
  async login(identifier, password, totpCode = '', otpCode = '') {
    // The sign-in field takes an email or a phone number; the backend decides
    // from the identifier itself.
    const trimmed = String(identifier || '').trim();
    const body = { identifier: trimmed, password };
    if (trimmed.includes('@')) body.email = trimmed;
    else body.phone = trimmed;
    if (totpCode) body.totpCode = totpCode;
    if (otpCode) body.otpCode = otpCode;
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

  async register(name, identifier, password, registerTicket = '') {
    // Sign-up accepts an email or a phone number, the same way sign-in does.
    const trimmed = String(identifier || '').trim();
    const body = { name, password };
    if (trimmed.includes('@')) body.email = trimmed;
    else body.phone = trimmed;
    // Phone sign-ups finish only with the one-time ticket issued after a
    // verified code. Email sign-ups never send one.
    if (registerTicket) body.registerTicket = registerTicket;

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

  /** OTP: request a 6-digit code on WhatsApp. Success means Wasender
   * confirmed it accepted the message for sending. */
  async sendOtp(phone, purpose) {
    const res = await apiRequest('/auth/otp/send', {
      method: 'POST',
      body: { phone, purpose },
    });
    return {
      success: Boolean(res?.success && res?.data?.sent),
      message: res?.message || 'Could not send the code.',
      data: res?.data || null,
    };
  },

  /** OTP: verify a code. For login this returns a loginTicket; the
   * session is issued only by completeOtpLogin. For register it returns
   * a registerTicket for authService.register. */
  async verifyOtp(phone, purpose, code) {
    const res = await apiRequest('/auth/otp/verify', {
      method: 'POST',
      body: { phone, purpose, code },
    });
    if (res?.success && res?.data) return res;
    return { success: false, message: res?.message || 'Invalid code.', data: null };
  },

  /** OTP login finish: exchange the loginTicket for a session. */
  async completeOtpLogin(loginTicket) {
    const res = await apiRequest('/auth/otp/login-complete', {
      method: 'POST',
      body: { loginTicket },
    });
    if (res && res.success && res.data) {
      await financialStore.init(res.data.user.id);
      return res;
    }
    return {
      success: false,
      message: res?.message || 'Verification expired. Please sign in again.',
      data: res?.data || null,
    };
  },

  /** Google Authenticator step for a login that already passed the SMS
   * code or Google sign-in. Needs the ticket from that step. */
  async complete2faLogin(ticket, code) {
    const res = await apiRequest('/auth/2fa/login', {
      method: 'POST',
      body: { ticket, code },
    });
    if (res && res.success && res.data) {
      await financialStore.init(res.data.user.id);
      return res;
    }
    return {
      success: false,
      message: res?.message || 'That Authenticator code is not correct.',
      data: res?.data || null,
    };
  },

  /**
   * Google Sign-In
   *   POST /auth/google -> verifies the Google ID token and opens a session
   */
  async loginWithGoogleIdToken(idToken) {
    const res = await apiRequest('/auth/google', {
      method: 'POST',
      body: { idToken },
    });

    if (res && res.success && res.data) {
      await financialStore.init(res.data.user.id);
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Google sign-in failed. Please try again.',
      data: res?.data || null,
    };
  },

  /**
   * Google browser sign-in
   *   POST /auth/google/browser-complete -> swaps the one-time ticket the
   *   browser handed back to the app for a normal session
   */
  async completeGoogleBrowserLogin(ticket) {
    const res = await apiRequest('/auth/google/browser-complete', {
      method: 'POST',
      body: { ticket },
    });

    if (res && res.success && res.data) {
      await financialStore.init(res.data.user.id);
      return res;
    }

    return {
      success: false,
      message: res?.message || 'Google sign-in expired. Please try again.',
      data: res?.data || null,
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

  async changePassword(currentPassword, newPassword) {
    const res = await apiRequest('/auth/change_password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    if (res && res.success) return res;
    return { success: false, message: res?.message || 'Could not change password', data: null };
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
