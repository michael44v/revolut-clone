import { Platform, AppState } from 'react-native';
import { apiRequest } from './api';

/**
 * One app-wide watcher for server-side changes (for example an admin adding
 * balance). It asks a tiny endpoint for a change token every few seconds and
 * calls onChange only when the token changes. This keeps every screen fresh
 * without each screen polling all of its data.
 *
 * On Android a push also reloads the app at once (see pushNotificationService).
 */

const POLL_MS = 4000;

function isHiddenOnWeb() {
  return (
    Platform.OS === 'web' &&
    typeof document !== 'undefined' &&
    document.visibilityState === 'hidden'
  );
}

export const realtimeSyncService = {
  watchChanges(onChange) {
    let stopped = false;
    let inFlight = false;
    let lastState = null;
    let timer = null;

    const tick = async () => {
      if (stopped || inFlight) return;
      if (AppState.currentState !== 'active' || isHiddenOnWeb()) return;

      inFlight = true;
      try {
        const res = await apiRequest('/sync/state');
        const state = res?.success ? res.data?.state : null;
        if (!state) return;

        if (lastState !== null && state !== lastState) {
          try {
            onChange();
          } catch (_e) {
            // A listener error must never stop the watcher.
          }
        }
        lastState = state;
      } catch (_e) {
        // Network hiccup: the next tick tries again.
      } finally {
        inFlight = false;
      }
    };

    tick();
    timer = setInterval(tick, POLL_MS);

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  },
};
