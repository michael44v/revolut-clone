import { Platform, AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { apiRequest } from './api';
import { storage } from '../utils/storage';

// Show a notification even while the app is open, so a support reply is never
// missed.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

const TOKEN_SAVED_FOR = 'app_push_token_saved_for';

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Notifications',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#066AA5',
  }).catch(() => {});
}

// The Expo push token must be tied to this EAS project. Without the projectId
// getExpoPushTokenAsync rejects and no token is ever saved, so the server has
// no way to reach the phone when the app is closed.
function getProjectId() {
  return (
    Constants?.expoConfig?.extra?.eas?.projectId ??
    Constants?.easConfig?.projectId ??
    null
  );
}

export const pushNotificationService = {
  async register() {
    try {
      if (!Device.isDevice) return { success: false, message: 'Not a physical device' };
      if (Platform.OS === 'web') return { success: false, message: 'Web has no push token' };

      // Android 13+ needs a channel before the permission prompt, otherwise
      // the prompt cannot appear and notifications stay silent.
      await ensureAndroidChannel();

      const { status: existing } = await Notifications.getPermissionsAsync();
      let finalStatus = existing;
      if (existing !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        return { success: false, message: 'Permission not granted' };
      }

      const projectId = getProjectId();
      const tokenData = projectId
        ? await Notifications.getExpoPushTokenAsync({ projectId })
        : await Notifications.getExpoPushTokenAsync();
      const token = tokenData?.data;
      if (!token) return { success: false, message: 'No push token' };

      // Save the token once per user. The server key is the token itself, so
      // skip the network call when this phone already saved it for this user.
      let alreadySaved = null;
      try {
        alreadySaved = await storage.getItem(`${TOKEN_SAVED_FOR}:${token}`);
      } catch (_e) {
        alreadySaved = null;
      }
      if (alreadySaved) return { success: true, token, cached: true };

      const res = await apiRequest('/notifications/register_token', {
        method: 'POST',
        body: { token, platform: Platform.OS },
      });
      if (res?.success) {
        try {
          await storage.setItem(`${TOKEN_SAVED_FOR}:${token}`, '1');
        } catch (_e) {
          // Ignore storage errors; the token is saved on the server.
        }
      }
      return { success: Boolean(res?.success), token };
    } catch (_e) {
      return { success: false, message: 'Push registration failed' };
    }
  },

  // Re-register when the app comes back to the foreground, so a token saved
  // before sign-in (or cleared on the server) is restored promptly.
  watchForeground(onRegister) {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && typeof onRegister === 'function') {
        onRegister().catch(() => {});
      }
    });
    return () => sub.remove();
  },

  // Run a callback when a push arrives while the app is open, so a balance
  // change made by an admin (or a support reply) shows without a reload.
  watchNotifications(onNotification) {
    if (Platform.OS === 'web') return () => {};
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      if (typeof onNotification === 'function') {
        try {
          onNotification(notification);
        } catch (_e) {
          // A listener error must never break notifications.
        }
      }
    });
    return () => sub.remove();
  },
};
