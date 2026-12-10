import { Platform } from 'react-native';
import { authService } from './authService';
import { apiRequest } from './api';

/**
 * Google Sign-In (no client secret).
 *
 * Native (iOS/Android): the native SDK returns a signed ID token; the backend
 * verifies it and opens the usual session.
 * Web: Google Identity Services returns the same ID token in the browser.
 *
 * The Web OAuth client ID is the audience Google puts in the ID token, so it
 * is the value the backend checks. Resolution order:
 *   1. EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID baked into the build
 *   2. GET /auth/google/config from the server (one server value feeds the
 *      APK, the web page, and the token check)
 */

const BUILD_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();

// The Web client ID is a public identifier (it appears in every web page that
// uses Google sign-in), so it is safe to ship in the app as a fallback. A
// build-baked value or the server value still wins over this fallback, so one
// ID stays the single source through env/server config. The fallback only
// guarantees the button never reports "not set up" because a fetch failed.
const FALLBACK_CLIENT_ID =
  '48258980980-ui9t5usuecrj1kd11loe39v7elcbqtmn.apps.googleusercontent.com';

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

/**
 * The package ships native code only, so it is imported lazily: a web build
 * never evaluates it.
 */
async function loadGoogleSignin() {
  // The native module only exists in a development/production build that
  // includes @react-native-google-signin. In Expo Go (or an old build) it is
  // absent, so importing it would throw an uncaught TurboModule error. Guard
  // first so we can return a readable message instead of crashing.
  const { NativeModules } = require('react-native');
  if (!NativeModules?.RNGoogleSignin) {
    throw new Error('NATIVE_MODULE_MISSING');
  }
  return import('@react-native-google-signin/google-signin');
}

let nativeConfiguredFor = '';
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
            if (notification?.getNotDisplayedReason?.() === 'opt_out_or_no_session_override') {
              // Fall through: prompt() already showed nothing; tell the user plainly.
            }
            done({ success: false, message: 'Google sign-in was closed. Tap the button and try again.' });
          }
        });
      })
  );
}

export async function signInWithGoogle() {
  const webClientId = await resolveGoogleClientId();
  if (!webClientId) {
    return {
      success: false,
      message: 'Google sign-in is not set up yet. Add the Google Web client ID on the server.',
    };
  }

  if (Platform.OS === 'web') {
    return signInWithGoogleWeb(webClientId);
  }

  let googleSignin;
  try {
    googleSignin = await loadGoogleSignin();
  } catch (e) {
    if (e?.message === 'NATIVE_MODULE_MISSING') {
      return {
        success: false,
        message: 'Google sign-in needs a development build. Run "eas build --profile development --platform android" and install the resulting APK.',
      };
    }
    return { success: false, message: 'Google sign-in is unavailable in this build.' };
  }

  const { GoogleSignin, isSuccessResponse } = googleSignin;

  try {
    if (nativeConfiguredFor !== webClientId) {
      GoogleSignin.configure({
        webClientId,
        scopes: ['profile', 'email'],
        offlineAccess: false,
      });
      nativeConfiguredFor = webClientId;
    }

    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }

    // A previous cancelled tap can leave a stale account; clear it so the
    // chooser always appears on an explicit tap.
    try {
      await GoogleSignin.signOut();
    } catch (_e) {
      // No previous session is fine.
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
    return { success: false, message: friendlyGoogleError(error) };
  }
}

function friendlyGoogleError(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  // DEVELOPER_ERROR (10) on Android almost always means the debug/release
  // signing key SHA-1 is missing from the Google Android OAuth client.
  if (code === '10' || code === 'DEVELOPER_ERROR' || /DEVELOPER_ERROR/i.test(message)) {
    return 'Google sign-in is not set up for this app build. Add this build’s SHA-1 fingerprint to the Android OAuth client in Google Cloud, then reinstall the app.';
  }
  if (/network|internet|connection/i.test(message)) {
    return 'Google sign-in needs an internet connection. Check your connection and try again.';
  }
  return message || 'Google sign-in failed. Please try again.';
}
