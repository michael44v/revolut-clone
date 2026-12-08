import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { authService } from './authService';

/**
 * Runs the Google OAuth round trip for the current platform.
 *
 *   · web    – redirects the tab to Google, comes back to /auth/google-callback
 *   · native – opens an in-app browser session and waits for the deep link
 *
 * Both paths receive a single-use `google_token` which is exchanged here for
 * the real session. Returns `{ success, message?, user, token, refreshToken }`.
 */

export const GOOGLE_CALLBACK_PATH = 'auth/google-callback';

export function googleWebRedirectUri() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return '';
  // Linking.createURL() returns the app scheme ("revolut://…") on web too, which
  // cannot be prefixed with the origin. Build the browser URL from the current
  // location instead, keeping any sub-path the app is served from.
  const { origin, pathname } = window.location;
  const base = pathname.replace(/\/(?:login|register|welcome|onboarding|auth\/google-callback)\/?$/, '');
  return `${origin}${base}/${GOOGLE_CALLBACK_PATH}`;
}

function parseParams(url) {
  const query = String(url || '').split('?')[1] || '';
  const params = {};
  query.split('&').forEach((pair) => {
    if (!pair) return;
    const [rawKey, rawValue = ''] = pair.split('=');
    params[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue.replace(/\+/g, ' '));
  });
  return params;
}

async function exchange(handoffToken) {
  return authService.loginWithGoogleToken(handoffToken);
}

/**
 * Called by the /auth/google-callback screen with the params the backend
 * appended to the deep link.
 */
export async function completeGoogleRedirect({ google_token, google_error }) {
  if (google_error) {
    return { success: false, message: google_error };
  }
  if (!google_token) {
    return { success: false, message: 'Google sign-in did not return a token.' };
  }
  return exchange(google_token);
}

export async function signInWithGoogle() {
  const redirectUri = googleWebRedirectUri();
  const urlRes = await authService.getGoogleAuthUrl(redirectUri || undefined);

  if (!urlRes.success) {
    return { success: false, message: urlRes.message };
  }

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      window.location.assign(urlRes.url);
    }
    return { success: false, pending: true, message: '' };
  }

  const callback = parseParams(googleWebRedirectUri() || '');
  const appRedirect = callback.redirect || Linking.createURL(GOOGLE_CALLBACK_PATH);
  // The backend always redirects to the app deep link for the native flow.
  const nativeUrlRes = await authService.getGoogleAuthUrl(appRedirect);
  const authUrl = nativeUrlRes.success ? nativeUrlRes.url : urlRes.url;

  const result = await WebBrowser.openAuthSessionAsync(authUrl, appRedirect, {
    showInRecents: true,
  });

  if (result.type === 'cancel' || result.type === 'dismiss') {
    return { success: false, message: 'Google sign-in was cancelled.' };
  }
  if (result.type !== 'success' || !result.url) {
    return { success: false, message: 'Google sign-in did not complete.' };
  }

  return completeGoogleRedirect(parseParams(result.url));
}
