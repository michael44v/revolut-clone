import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { storage } from '../utils/storage';
import { authService, normalizeAvatarUrl } from '../services/authService';
import { signInWithGoogle as runGoogleFlow } from '../services/googleAuth';
import { apiRequest } from '../services/api';
import { realtimeSyncService } from '../services/realtimeSyncService';

const AUTH_TOKEN_KEY = 'app_auth_jwt_token';
const AUTH_USER_KEY = 'app_auth_user_data';

const AuthContext = createContext({
  user: null,
  isAuthenticated: false,
  isDemoUser: false,
  isLoading: true,
  login: async () => {},
  loginWithGoogle: async () => {},
  loginAsDemo: async () => {},
  register: async () => {},
  sendOtp: async () => {},
  verifyOtp: async () => {},
  completeOtpLogin: async () => {},
  complete2faLogin: async () => {},
  logout: async () => {},
  updateUser: () => {},
  refreshUser: async () => null,
});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isDemoUser, setIsDemoUser] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function restoreSession() {
      try {
        const storedToken = await storage.getItem(AUTH_TOKEN_KEY);
        const storedUserData = await storage.getItem(AUTH_USER_KEY);
        if (storedToken && storedUserData) {
          const parsedUser = JSON.parse(storedUserData);
          if (parsedUser) parsedUser.avatar = normalizeAvatarUrl(parsedUser.avatar);
          setUser(parsedUser);
          setIsDemoUser(Boolean(parsedUser.isDemo));
          const { financialStore } = await import('../services/financialStore');
          await financialStore.init(parsedUser.id);
        }
      } catch (err) {
        console.warn('Failed restoring auth session:', err);
      } finally {
        setIsLoading(false);
      }
    }
    restoreSession();
  }, []);

  // Save the phone push token before asking for permission, so a support
  // agent reply reaches the phone when the app is closed. Re-register when
  // the app returns to the front, in case the token changed.
  useEffect(() => {
    if (!user?.id) return undefined;
    let stopWatch = null;
    let stopNotify = null;
    let cancelled = false;
    const onWeb = Platform.OS === 'web';
    // Reload wallets and lists at once, so an admin balance change or a
    // support reply is on screen without a manual refresh.
    const reloadAppData = () => {
      import('../services/financialStore')
        .then((mod) => mod.financialStore.notify())
        .catch(() => {});
    };
    (async () => {
      try {
        // Web has no push token, but it still reloads when the tab comes
        // back to the front or a push arrives while the browser is open.
        const m = await import('../services/pushNotificationService');
        if (cancelled) return;
        if (!onWeb) await m.pushNotificationService.register();
        // Ask for the location once, in the background, so the admin logs
        // can show the device name and the exact GPS place.
        if (!onWeb) {
          try {
            const location = await import('../services/deviceContextService');
            location.refreshDeviceContext();
          } catch (_e) {
            // Location is optional.
          }
        }
        if (!cancelled) {
          stopWatch = m.pushNotificationService.watchForeground(() => {
            reloadAppData();
            return onWeb ? Promise.resolve() : m.pushNotificationService.register();
          });
          stopNotify = m.pushNotificationService.watchNotifications(reloadAppData);
        }
      } catch (_e) {
        // Push registration must never break sign-in.
      }
    })();
    return () => {
      cancelled = true;
      if (stopWatch) stopWatch();
      if (stopNotify) stopNotify();
    };
    // Only re-register when the signed-in user changes.
  }, [user?.id]);

  const login = async (email, password, totpCode = '', otpCode = '') => {
    const response = await authService.login(email, password, totpCode, otpCode);
    if (response.success && response.data) {
      const { user: userData, token } = response.data;
      if (userData) userData.avatar = normalizeAvatarUrl(userData.avatar);
      setUser(userData);
      setIsDemoUser(false);
      await storage.setItem(AUTH_TOKEN_KEY, token);
      await storage.setItem(AUTH_USER_KEY, JSON.stringify(userData));
      return { success: true, requires2fa: false };
    }
    const requires2fa = Boolean(response?.data?.requires2fa);
    const requiresOtp = Boolean(response?.data?.requiresOtp);
    return { success: false, message: response?.message || 'Login failed', requires2fa, requiresOtp };
  };

  const applySession = async (response, demo = false) => {
    const { user: userData, token } = response.data;
    if (userData) userData.avatar = normalizeAvatarUrl(userData.avatar);
    setUser(userData);
    setIsDemoUser(demo);
    await storage.setItem(AUTH_TOKEN_KEY, token);
    await storage.setItem(AUTH_USER_KEY, JSON.stringify(userData));
    return { success: true, isNewUser: Boolean(response.data.isNewUser) };
  };

  // Opens Google in the phone browser; the one-time ticket it returns is
  // exchanged for a Revolut session by the backend.
  const loginWithGoogle = async () => {
    try {
      const result = await runGoogleFlow();
      if (result?.success) return await applySession(result);
      return {
        success: false,
        pending: Boolean(result?.pending),
        requires2fa: Boolean(result?.data?.requires2fa),
        ticket: result?.data?.ticket || '',
        message: result?.message || 'Google sign-in failed',
      };
    } catch (_e) {
      return { success: false, message: 'Google sign-in failed. Please try again.' };
    }
  };

  const loginAsDemo = async () => {
    const response = await authService.loginAsDemo();
    if (response.success && response.data) {
      const { user: userData, token } = response.data;
      if (userData) userData.avatar = normalizeAvatarUrl(userData.avatar);
      setUser(userData);
      setIsDemoUser(true);
      await storage.setItem(AUTH_TOKEN_KEY, token);
      await storage.setItem(AUTH_USER_KEY, JSON.stringify(userData));
      return { success: true };
    }
    return { success: false, message: 'Failed to start demo' };
  };

  const register = async (name, email, password, registerTicket = '') => {
    const response = await authService.register(name, email, password, registerTicket);
    if (response.success && response.data) {
      const { user: userData, token } = response.data;
      if (userData) userData.avatar = normalizeAvatarUrl(userData.avatar);
      setUser(userData);
      setIsDemoUser(false);
      await storage.setItem(AUTH_TOKEN_KEY, token);
      await storage.setItem(AUTH_USER_KEY, JSON.stringify(userData));
      return { success: true };
    }
    return { success: false, message: response.message || 'Registration failed' };
  };

  // OTP helpers. The backend owns every rule (expiry, attempts,
  // resend limits); these only forward calls and apply finished sessions.
  const sendOtp = async (phone, purpose) => authService.sendOtp(phone, purpose);
  const verifyOtp = async (phone, purpose, code) => authService.verifyOtp(phone, purpose, code);
  const completeOtpLogin = async (loginTicket) => {
    const response = await authService.completeOtpLogin(loginTicket);
    if (response.success && response.data) {
      return applySession(response);
    }
    return {
      success: false,
      message: response.message || 'Verification expired. Please sign in again.',
      requires2fa: Boolean(response?.data?.requires2fa),
      ticket: response?.data?.ticket || '',
    };
  };

  // Second step for a 2FA account after the SMS code or Google sign-in.
  const complete2faLogin = async (ticket, code) => {
    const response = await authService.complete2faLogin(ticket, code);
    if (response.success && response.data) {
      return applySession(response);
    }
    return {
      success: false,
      message: response.message || 'That Authenticator code is not correct.',
      requires2fa: Boolean(response?.data?.requires2fa ?? true),
    };
  };

  const logout = async () => {
    try {
      await authService.logout();
    } catch (_e) {
      // Ignore
    } finally {
      setUser(null);
      setIsDemoUser(false);
      try {
        await storage.deleteItem(AUTH_TOKEN_KEY);
        await storage.deleteItem(AUTH_USER_KEY);
      } catch (_err) {
        // Ignore
      }
    }
  };

  // Pull the live profile so KYC status (and tier) reflect an admin decision
  // without the user having to sign out and back in.
  const refreshUser = React.useCallback(async () => {
    try {
      const res = await apiRequest('/users/profile');
      const profile = res?.data?.profile;
      if (res?.success && profile) {
        setUser((prev) => {
          if (!prev) return prev;
          const next = {
            ...prev,
            name: profile.name || prev.name,
            phone: profile.phone ?? prev.phone,
            tier: profile.tier,
            kycStatus: profile.kycStatus,
          };
          storage.setItem(AUTH_USER_KEY, JSON.stringify(next)).catch(() => {});
          return next;
        });
        return profile;
      }
    } catch (_e) {
      // Keep the cached profile when the network call fails.
    }
    return null;
  }, []);

  // Watch for server-side changes (for example an admin adding balance) on any
  // screen. A push reloads at once on Android; this covers web and the time
  // when push is off or not allowed.
  useEffect(() => {
    if (!user?.id) return undefined;
    const stop = realtimeSyncService.watchChanges(() => {
      import('../services/financialStore')
        .then((mod) => mod.financialStore.notify())
        .catch(() => {});
      refreshUser();
    });
    return stop;
  }, [user?.id, refreshUser]);

  const updateUser = (updater) => {
    setUser((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      if (next) next.avatar = normalizeAvatarUrl(next.avatar);
      storage.setItem(AUTH_USER_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isDemoUser,
        isLoading,
        login,
        loginWithGoogle,
        loginAsDemo,
        register,
        sendOtp,
        verifyOtp,
        completeOtpLogin,
        complete2faLogin,
        logout,
        updateUser,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
