import { storage } from '../utils/storage';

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

  const fullUrl = `${API_BASE_URL}${cleanEndpoint}`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    const response = await fetch(fullUrl, {
      method,
      headers: requestHeaders,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    let data;
    try {
      data = await response.json();
    } catch (_e) {
      const text = await response.text().catch(() => '');
      return {
        success: false,
        message: `Server returned an invalid response (${response.status})`,
        data: null,
        isNetworkError: true,
        raw: text.slice(0, 200),
      };
    }
    return data;
  } catch (err) {
    return {
      success: false,
      message: err.name === 'AbortError' ? 'Request timed out' : (err?.message ? `${err.name || 'Error'}: ${err.message}` : 'Network error occurred'),
      data: null,
      isNetworkError: true,
    };
  }
}
