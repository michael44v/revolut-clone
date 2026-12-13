import { Platform } from 'react-native';
import * as Device from 'expo-device';
import { storage } from '../utils/storage';

const CACHE_KEY = 'app_device_context';
const cache = { value: null, expiresAt: 0, promise: null };

function clean(text, max = 120) {
  const value = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '';
  return value ? value.slice(0, max) : '';
}

function deviceLabel() {
  const bits = [];
  if (Device.deviceName) bits.push(Device.deviceName);
  if (Device.brand) bits.push(Device.brand);
  if (Device.modelName && Device.modelName !== Device.deviceName) bits.push(Device.modelName);
  const text = bits.filter(Boolean).join(' ');
  if (text) return clean(text);
  return Platform.OS === 'ios' ? 'iPhone' : Platform.OS === 'android' ? 'Android phone' : 'Web browser';
}

function streetLine(place) {
  if (!place) return '';
  const number = clean(place.streetNumber);
  const street = clean(place.street);
  const both = [number, street].filter(Boolean).join(' ');
  return clean(both || street || place.name || '', 160);
}

function toContext(coords, place) {
  const lat = Number(coords?.latitude);
  const lon = Number(coords?.longitude);
  const parts = {
    device: deviceLabel(),
    platform: Platform.OS,
    osVersion: clean(Device.osVersion || String(Platform.Version || ''), 40),
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lon) ? lon : null,
    streetAddress: streetLine(place),
    city: clean(place?.city || place?.subregion || place?.district),
    state: clean(place?.region),
    country: clean(place?.country),
    countryCode: clean(place?.isoCountryCode, 8),
    postalCode: clean(place?.postalCode, 20),
  };
  return parts;
}

async function readCached() {
  try {
    const raw = await storage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Date.now() - (parsed.savedAt || 0) < 6 * 60 * 60 * 1000) {
      const { savedAt, ...context } = parsed;
      return context;
    }
  } catch (_e) {
    // A bad cache must never break a request.
  }
  return null;
}

async function saveCached(context) {
  try {
    await storage.setItem(CACHE_KEY, JSON.stringify({ ...context, savedAt: Date.now() }));
  } catch (_e) {
    // Ignore storage failures.
  }
}

async function collect(force) {
  let coords = null;
  let place = null;
  try {
    const Location = await import('expo-location');
    const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
    if (permission?.status === 'granted' || permission?.granted) {
      coords =
        (await Location.getLastKnownPositionAsync().catch(() => null)) ||
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy?.Balanced ?? 3 })
          .catch(() => null));
      if (coords?.coords) {
        const found = await Location.reverseGeocodeAsync(coords.coords).catch(() => null);
        place = Array.isArray(found) && found.length ? found[0] : null;
      }
      coords = coords?.coords || null;
    }
  } catch (_e) {
    // Location is optional. The server still gets the device and the area.
  }
  const context = toContext(coords, place);
  if (context.latitude !== null || context.streetAddress || context.city) {
    await saveCached(context).catch(() => null);
  }
  return context;
}

/**
 * Device name plus the exact GPS place, for the admin request logs.
 * Fast path: the last saved place. Slow path (first run, or force=true):
 * ask for permission once, read the last known GPS point, then turn the
 * latitude and longitude into a street address on the phone.
 */
export async function getDeviceContext({ force = false } = {}) {
  const now = Date.now();
  if (cache.value && now < cache.expiresAt && !force) return cache.value;
  if (cache.promise && !force) return cache.promise;

  cache.promise = (async () => {
    if (!force) {
      const cached = await readCached();
      if (cached) {
        cache.value = cached;
        cache.expiresAt = now + 60 * 1000;
        return cached;
      }
    }
    const context = await collect(force);
    cache.value = context;
    cache.expiresAt = Date.now() + 60 * 1000;
    return context;
  })();

  try {
    return await cache.promise;
  } finally {
    cache.promise = null;
  }
}

/** Ask for location permission once, then refresh the saved place. */
export async function refreshDeviceContext() {
  try {
    const Location = await import('expo-location');
    const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
    if (permission?.status !== 'granted' && !permission?.granted) {
      await Location.requestForegroundPermissionsAsync().catch(() => null);
    }
  } catch (_e) {
    // Location is optional.
  }
  return getDeviceContext({ force: true });
}

export function deviceContextHeaders(context) {
  const headers = {};
  const valueOf = (key) => {
    const value = context?.[key];
    return value === null || value === undefined ? '' : String(value);
  };
  const put = (name, key, max = 400) => {
    const value = valueOf(key);
    if (value) headers[name] = encodeURIComponent(value.slice(0, max));
  };
  put('X-Device-Name', 'device');
  put('X-Device-Platform', 'platform', 20);
  put('X-Device-OS', 'osVersion', 40);
  put('X-Latitude', 'latitude', 30);
  put('X-Longitude', 'longitude', 30);
  put('X-Street-Address', 'streetAddress');
  put('X-City', 'city');
  put('X-State', 'state');
  put('X-Country', 'country');
  put('X-Country-Code', 'countryCode', 8);
  put('X-Postal-Code', 'postalCode', 20);
  return headers;
}
