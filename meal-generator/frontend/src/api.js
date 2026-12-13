const apiBaseUrl = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function apiFetch(path, options = {}) {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new TypeError('API paths must start with /.');
  }

  return fetch(apiBaseUrl + path, {
    ...options,
    // Required for the HttpOnly admin session cookie when the API is on Vercel.
    credentials: 'include',
  });
}
