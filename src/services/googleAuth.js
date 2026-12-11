import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { authService } from './authService';
import { apiRequest, API_BASE_URL } from './api';

/**
 * Google Sign-In (no client secret).
 *
 * Phone (iOS/Android): Google blocks its sign-in page inside an app web view,
 * so the sign-in opens in the real browser (Chrome Custom Tab / Safari sheet).
 * The server then returns to the app with a one-time ticket:
 *
 *   app -> google_browser.php (browser) -> Google -> google_browser_callback.php
 *       -> revolut://auth-callback?ticket=... -> /auth/google/browser-complete
 *
 * Web: Google Identity Services returns a signed ID token in the page.
 *
 * The Web OAuth client ID is the audience Google puts in the ID token, so it
 * is the value the backend checks. Resolution order:
 *   1. EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID baked into the build
 *   2. GET /auth/google/config from the server
 */

const BUILD_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();

// The Web client ID is a public identifier (it appears in every web page that
// uses Google sign-in), so it is safe to ship in the app as a fallback.
const FALLBACK_CLIENT_ID =
  '48258980980-ui9t5usuecrj1kd11loe39v7elcbqtmn.apps.googleusercontent.com';

/** Deep link the browser uses to hand the result back to the app. */
export const GOOGLE_RETURN_URL = 'revolut://auth-callback';

let cachedClientId = BUILD_CLIENT_ID || FALLBACK_CLIENT_ID || null;
let clientIdPromise = null;

export function googleWebClientId() {
  return cachedClientId || '';
}

export async function resolveGoogleClientId(force = false) {
  if (cachedClientId && !force) return cachedClientId;
  if (clientIdPromise && !force) return clientIdPromise;

  clientIdPromise = (async () => {
    try {
      const res = await apiRequest('/auth/google/config');
      const id = String(res?.data?.webClientId || '').trim();
      if (id) cachedClientId = id;
    } catch (_e) {
      // Keep the build or fallback value; callers report clearly only when
      // every source is empty.
    }
    return cachedClientId || '';
  })();

  try {
    return await clientIdPromise;
  } finally {
    clientIdPromise = null;
  }
}

let webScriptPromise = null;

function loadGoogleIdentityScript() {
  if (webScriptPromise) return webScriptPromise;
  webScriptPromise = new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('Google sign-in is unavailable here.'));
      return;
    }
    const existing = document.getElementById('google-identity-services');
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-identity-services';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Google sign-in. Check your connection.'));
    document.head.appendChild(script);
  });
  return webScriptPromise;
}

function signInWithGoogleWeb(clientId) {
  return loadGoogleIdentityScript().then(
    () =>
      new Promise((resolve) => {
        const google = globalThis.google;
        if (!google?.accounts?.id) {
          resolve({ success: false, message: 'Google sign-in is unavailable in this browser.' });
          return;
        }
        let settled = false;
        const done = (value) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            const credential = String(response?.credential || '').trim();
            if (!credential) {
              done({ success: false, message: 'Google did not return a sign-in token. Try again.' });
              return;
            }
            try {
              done(await authService.loginWithGoogleIdToken(credential));
            } catch (_e) {
              done({ success: false, message: 'Google sign-in failed. Please try again.' });
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        google.accounts.id.prompt((notification) => {
          if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
            done({ success: false, message: 'Google sign-in was closed. Tap the button and try again.' });
          }
        });
      })
  );
}

/** Reads `ticket` from the deep link the browser returned. */
function ticketFromUrl(url) {
  const text = String(url || '');
  const match = /[?&]ticket=([^&#]+)/.exec(text);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]).trim();
  } catch (_e) {
    return match[1].trim();
  }
}

/**
 * Opens Google in the real browser and finishes the sign-in with the ticket
 * the server hands back to the app.
 */
export async function signInWithGoogleBrowser() {
  const startUrl = `${API_BASE_URL}/auth/google_browser.php?return=${encodeURIComponent(
    GOOGLE_RETURN_URL
  )}`;

  let result;
  try {
    result = await WebBrowser.openAuthSessionAsync(startUrl, GOOGLE_RETURN_URL);
  } catch (_e) {
    return {
      success: false,
      message: 'Could not open the browser for Google sign-in. Please try again.',
    };
  }

  if (!result || result.type !== 'success' || !result.url) {
    return {
      success: false,
      message: result?.type === 'opened' ? 'Google sign-in is still open in the browser.' : 'Google sign-in was closed.',
    };
  }

  const ticket = ticketFromUrl(result.url);
  if (!ticket) {
    return { success: false, message: 'Google sign-in did not finish. Please try again.' };
  }

  return authService.completeGoogleBrowserLogin(ticket);
}

export async function signInWithGoogle() {
  if (Platform.OS === 'web') {
    const webClientId = await resolveGoogleClientId();
    if (!webClientId) {
      return {
        success: false,
        message: 'Google sign-in is not set up yet. Add the Google Web client ID on the server.',
      };
    }
    return signInWithGoogleWeb(webClientId);
  }

  return signInWithGoogleBrowser();
}
