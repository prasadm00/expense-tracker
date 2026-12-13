export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export const qs = (obj = {}) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function send(method, path, body) {
  return fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'XMLHttpRequest', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function request(method, path, body, { blob = false } = {}) {
  let res;
  try {
    try {
      res = await send(method, path, body);
    } catch (e) {
      // A sleeping free server can drop the first request. Reads are safe to retry; writes are not.
      if (method !== 'GET') throw e;
      await sleep(3000);
      res = await send(method, path, body);
    }
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection. A free server can take up to a minute to wake up, so try again shortly. Nothing was saved.');
  }
  if (blob && res.ok) return res.blob();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data.details?.map((d) => d.message).join('. ');
    if (res.status === 401 && !path.startsWith('/auth/login') && path !== '/auth/me') onUnauthorized();
    throw new ApiError(res.status, detail || data.error || 'Request failed', data.details);
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b ?? {}),
  put: (p, b) => request('PUT', p, b),
  del: (p, b) => request('DELETE', p, b),
  blob: (p) => request('GET', p, undefined, { blob: true }),
};
