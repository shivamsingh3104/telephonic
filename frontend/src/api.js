// Same-origin by default: the backend serves the built frontend, so relative
// URLs always point at the correct server (local dev is proxied via Vite).
// Set VITE_SERVER_URL only when the frontend is hosted on a different origin.
const SERVER_URL = import.meta.env.VITE_SERVER_URL || '';

function getToken() {
  return localStorage.getItem('token');
}

async function req(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(SERVER_URL + path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  register: (body) => req('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body) => req('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => req('/api/auth/me'),
  createWidget: (body) => req('/api/widgets', { method: 'POST', body: JSON.stringify(body) }),
  myWidgets: () => req('/api/widgets'),
  updateWidget: (id, body) => req(`/api/widgets/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  adminOverview: () => req('/api/admin/overview'),
  adminUsers: () => req('/api/admin/users'),
  adminWidgets: () => req('/api/admin/widgets'),
  adminEvents: () => req('/api/admin/events'),
  getRtcConfig: () => req('/api/rtc'),
  serverUrl: SERVER_URL,
  // Origin the widget script should be loaded from. Same-origin when no
  // VITE_SERVER_URL is set (single Render service), otherwise the configured one.
  origin: SERVER_URL || window.location.origin,
};
