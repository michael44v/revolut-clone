import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as Device from 'expo-device';
import { apiRequest } from './api';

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

    try {
      await apiRequest('/notifications/register_token', {
        method: 'POST',
        body: { token, platform: Platform.OS },
      });
    } catch (_e) {
      // ignore
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: AndroidImportance.MAX,
      });
    }

    return { success: true, token };
  },
};
