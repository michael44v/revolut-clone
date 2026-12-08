import { Platform } from 'react-native';
import { authService } from './authService';

/**
 * Google Sign-In (native, no client secret).
 *
 * The app talks to Google with the native SDK, receives a signed ID token and
 * hands that token to the backend, which verifies it against Google's public
 * keys and opens the usual Revolut session. No client secret and no redirect
 * URL are involved on either side.
 *
 * The Web OAuth client ID (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID) is the audience
 * Google puts in the ID token, so it is the value the backend checks.
 */

const WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();

let configured = false;

export function googleWebClientId() {
  return WEB_CLIENT_ID;
}

/**
 * The package ships native code only, so it is imported lazily: a web build
 * never evaluates it.
 */
async function loadGoogleSignin() {
  return import('@react-native-google-signin/google-signin');
}

export async function signInWithGoogle() {
  if (Platform.OS === 'web') {
    return { success: false, message: 'Google sign-in is available in the iOS and Android app.' };
  }
  if (!WEB_CLIENT_ID) {
    return { success: false, message: 'Google sign-in is not configured for this build.' };
  }

  let googleSignin;
  try {
    googleSignin = await loadGoogleSignin();
  } catch (_e) {
    return { success: false, message: 'Google sign-in is unavailable in this build.' };
  }

  const { GoogleSignin, isSuccessResponse } = googleSignin;

  try {
    if (!configured) {
      GoogleSignin.configure({
        webClientId: WEB_CLIENT_ID,
        scopes: ['profile', 'email'],
        offlineAccess: false,
      });
      configured = true;
    }

    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }

    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
      return { success: false, message: 'Google sign-in was cancelled.' };
    }

    const idToken = response.data?.idToken;
    if (!idToken) {
      return { success: false, message: 'Google did not return an ID token for this account.' };
    }

    return await authService.loginWithGoogleIdToken(idToken);
  } catch (error) {
    if (error?.code === 'SIGN_IN_CANCELLED' || error?.code === '12501') {
      return { success: false, message: 'Google sign-in was cancelled.' };
    }
    if (error?.code === 'PLAY_SERVICES_NOT_AVAILABLE') {
      return { success: false, message: 'Google Play Services is not available on this device.' };
    }
    return { success: false, message: error?.message || 'Google sign-in failed. Please try again.' };
  }
}
