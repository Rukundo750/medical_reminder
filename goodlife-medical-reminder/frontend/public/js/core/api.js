/**
 * Small wrapper around fetch for the JSON API. The session cookie is
 * httpOnly, so it is sent automatically and never touched by JavaScript.
 */
import { getLang } from './i18n.js';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `Request failed (${status})`);
    this.status = status;
    this.errors = body?.errors || [];
    this.code = body?.code;
    this.detail = body?.detail;
  }
}

const OFFLINE = {
  en: 'Cannot reach the server. Check your connection and try again.',
  rw: 'Ntibishobotse kugera kuri seriveri. Reba murandasi yawe wongere ugerageze.',
  fr: 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.',
  sw: 'Imeshindikana kufikia seva. Angalia muunganisho wako kisha ujaribu tena.',
};

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        'X-Lang': getLang(), // server replies with messages in the user's language
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, { message: OFFLINE[getLang()] || OFFLINE.en });
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  // Session expired mid-use: back to sign-in. (/auth/* callers handle 401 themselves.)
  if (res.status === 401 && !path.startsWith('/auth/')) {
    window.location.replace('/login.html?expired=1');
    throw new ApiError(401, data);
  }
  if (res.status === 403 && data?.code === 'PASSWORD_CHANGE_REQUIRED') {
    window.location.hash = '#/change-password';
    throw new ApiError(403, data);
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/** Build a query string, skipping empty values. */
export function qs(params = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') p.set(k, v);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const api = {
  get: (path, params) => request('GET', path + qs(params)),
  post: (path, body = {}) => request('POST', path, body),
  put: (path, body = {}) => request('PUT', path, body),
  patch: (path, body = {}) => request('PATCH', path, body),
};
