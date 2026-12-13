import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as Device from 'expo-device';
import { apiRequest } from './api';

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

export const pushNotificationService = {
  async register() {
    if (!Device.isDevice) return { success: false, message: 'Not a physical device' };

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return { success: false, message: 'Permission not granted' };
    }

    const tokenData = await Notifications.getExpoPushTokenAsync();
    const token = tokenData?.data;
    if (!token) return { success: false, message: 'No push token' };

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: AndroidImportance.MAX,
      });
    }

    try {
      await apiRequest('/notifications/register_token', {
        method: 'POST',
        body: { token, platform: Platform.OS },
      });
    } catch (_e) {
      // ignore
    }

    return { success: true, token };
  },
};
