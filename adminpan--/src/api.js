const API_BASE =
  import.meta.env.VITE_API_BASE_URL || 'https://volut.online/revolut_api/backend/api/v1';

export function getToken() {
  return localStorage.getItem('admin_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('admin_token', token);
  else localStorage.removeItem('admin_token');
}

// Multipart POST (file uploads). The browser sets the boundary header.
export async function apiUpload(path, formData, { token } = {}) {
  const authToken = token || getToken();
  const res = await fetch(`${API_BASE}/${path.replace(/^\/+/, '')}`, {
    method: 'POST',
    headers: {
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: formData,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.message || `Request failed (${res.status})`);
  }
  return json.data;
}

export async function api(path, { method = 'GET', body, token } = {}) {
  const authToken = token || getToken();
  const res = await fetch(`${API_BASE}/${path.replace(/^\/+/, '')}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.message || `Request failed (${res.status})`);
  }
  return json.data;
}
