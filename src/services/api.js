import { storage } from '../utils/storage';
import { deviceContextHeaders, getDeviceContext } from './deviceContextService';

/**
 * Centralized API client for the procedural PHP backend.
 *
 * Base URL resolution (first match wins):
 *   1. `EXPO_PUBLIC_API_URL` inlined at build time
 *   2. The default deployment below
 *
 * Requests are sent WITHOUT a `.php` suffix. `backend/index.php` resolves
 * `/api/v1/<route>` whether Apache rewrites it (`.htaccess`) or the PHP
 * built-in server routes it, and it also tolerates legacy `.php` requests.
 */

const DEFAULT_API_BASE_URL = 'https://volut.online/revolut_api/backend/api/v1';

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, '');

const AUTH_TOKEN_KEY = 'app_auth_jwt_token';

// Mobile networks (and Expo's fetch implementation) occasionally drop or
// cancel a request before the response arrives. One quick retry hides that,
// while the short first timeout keeps a dead connection from hanging the UI.
const configuredTimeout = Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS);
const BASE_TIMEOUT_MS =
  Number.isFinite(configuredTimeout) && configuredTimeout >= 3000 ? configuredTimeout : 30000;
const ATTEMPT_TIMEOUTS_MS = [Math.min(BASE_TIMEOUT_MS, 15000), BASE_TIMEOUT_MS];

function isCancelOrAbort(err) {
  if (!err) return false;
  const message = String(err.message || '');
  return (
    err.name === 'AbortError' ||
    err.name === 'TimeoutError' ||
    /abort|cancel|timed out|timeout/i.test(message)
  );
}

function networkFailure(err, url, method) {
  const cancelled = isCancelOrAbort(err);
  const raw = `${err?.name || 'Error'}: ${err?.message || 'Network request failed'}`;
  // A POST that times out may still have completed on the server. Say so
  // plainly instead of claiming it failed.
  if (method !== 'GET') {
    return {
      success: false,
      message: cancelled
        ? 'The server took too long to answer. Check your transactions before you send again — this payment may already have gone through.'
        : 'Unable to reach the server. Check your transactions before you send again — this payment may already have gone through.',
      data: null,
      isNetworkError: true,
      uncertain: true,
      debug: raw,
    };
  }
  return {
    success: false,
    message: cancelled
      ? `The server took too long to respond (${url}). Please check your connection and try again.`
      : `Unable to reach the server (${url}). Please check your internet connection and try again.`,
    data: null,
    isNetworkError: true,
    debug: raw,
  };
}

function buildRequestUrl(endpoint) {
  let cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  // Defensive: the router accepts both styles, but always ask for the clean path.
  cleanEndpoint = cleanEndpoint.replace(/\.php(?=$|\?)/, '');

  // volut.online is served by nginx as a directory tree: single-segment endpoints
  // without a trailing slash get a 301 redirect that drops the request body on
  // POST/PUT (and breaks query handling). Append a slash only for those.
  const qIndex = cleanEndpoint.indexOf('?');
  const pathPart = qIndex === -1 ? cleanEndpoint : cleanEndpoint.slice(0, qIndex);
  const queryPart = qIndex === -1 ? '' : cleanEndpoint.slice(qIndex);
  if (/^\/[^\/]+$/.test(pathPart) && !pathPart.endsWith('/')) {
    cleanEndpoint = `${pathPart}/${queryPart}`;
  }

  return `${API_BASE_URL}${cleanEndpoint}`;
}

/**
 * Send the request over React Native's built-in XMLHttpRequest (OkHttp on
 * Android, NSURLSession on iOS) instead of the global `fetch`.
 *
 * Expo SDK 58 installs its own `expo/fetch` as the global fetch, and that
 * implementation reports every aborted request as
 * "fetch failed: Fetch request has been canceled", can deadlock on abort and
 * intermittently drops response bodies on Android. XMLHttpRequest has working
 * timeouts, real cancellation and stable body handling on both platforms.
 */
function sendRequest(url, method, headers, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const xhr = new globalThis.XMLHttpRequest();
    let settled = false;

    const fail = (name, message) => {
      if (settled) return;
      settled = true;
      const error = new Error(message);
      error.name = name;
      reject(error);
    };

    xhr.open(method, url, true);
    xhr.timeout = timeoutMs;

    Object.entries(headers).forEach(([header, value]) => {
      if (value === undefined || value === null || value === '') return;
      try {
        xhr.setRequestHeader(header, String(value));
      } catch (_e) {
        // Ignore headers the platform refuses to set.
      }
    });

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      resolve({ status: xhr.status, text: xhr.responseText || '' });
    };
    xhr.onerror = () => fail('TypeError', 'Network request failed');
    xhr.ontimeout = () => fail('TimeoutError', 'Request timed out');
    xhr.onabort = () => fail('AbortError', 'Request aborted');

    try {
      xhr.send(body ? JSON.stringify(body) : null);
    } catch (_e) {
      fail('TypeError', 'Network request failed');
    }
  });
}

export async function apiRequest(endpoint, { method = 'GET', body, token, headers = {} } = {}) {
  let authToken = token;
  if (!authToken) {
    try {
      authToken = await storage.getItem(AUTH_TOKEN_KEY);
    } catch (_e) {
      authToken = null;
    }
  }

  const requestHeaders = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...headers,
  };

  if (authToken) {
    requestHeaders.Authorization = `Bearer ${authToken}`;
  }

  // Device name and GPS place for the admin request logs. The cached place
  // costs no time; a first request may take a moment while the phone works
  // out its position, and the server logs what it gets.
  try {
    Object.assign(requestHeaders, deviceContextHeaders(await getDeviceContext()));
  } catch (_e) {
    // Device context must never break a request.
  }

  const fullUrl = buildRequestUrl(endpoint);

  let response = null;
  let lastError = null;

  for (let attempt = 0; attempt < ATTEMPT_TIMEOUTS_MS.length; attempt += 1) {
    try {
      response = await sendRequest(fullUrl, method, requestHeaders, body, ATTEMPT_TIMEOUTS_MS[attempt]);
      break;
    } catch (err) {
      lastError = err;
      console.warn('[api] request failed', fullUrl, err?.name, err?.message, 'attempt', attempt + 1);
      // Only retry idempotent requests. Re-sending a POST/PUT after a timeout
      // can double-charge the user (buy/send), and the stalled first attempt is
      // usually what pushes a shared host into its resource limit (empty 508).
      const canRetry = method === 'GET' && attempt < ATTEMPT_TIMEOUTS_MS.length - 1;
      if (!canRetry) {
        return networkFailure(err, fullUrl, method);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  if (!response) {
    return networkFailure(lastError, fullUrl, method);
  }

  const rawText = response.text || '';

  if (!rawText) {
    // 508/503/504 come from the host (nginx resource limit), not from PHP, and
    // carry no JSON body. Tell the user to retry shortly instead of showing a
    // raw "empty response" error.
    const hostBusy = [502, 503, 504, 508].includes(response.status);
    return {
      success: false,
      message: hostBusy
        ? `The server is temporarily at its resource limit (${response.status}). Please wait a few seconds and try again.`
        : `The server returned an empty response (${response.status}). Please try again.`,
      data: null,
      isNetworkError: true,
      uncertain: method !== 'GET',
    };
  }

  try {
    return JSON.parse(rawText);
  } catch (_e) {
    return {
      success: false,
      message: `The server returned an invalid response (${response.status})`,
      data: null,
      isNetworkError: true,
      raw: rawText.slice(0, 200),
    };
  }
}
