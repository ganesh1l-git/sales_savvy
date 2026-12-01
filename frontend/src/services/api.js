import axios from 'axios';

const API_TIMEOUT_MS = 5000;
const API_FAILURE_COOLDOWN_MS = 30000;

let spaFallbackDetected = false;
let apiUnavailableUntil = 0;

/**
 * Returns true if calling the REST backend (/api or VITE_API_URL) makes sense.
 * On static Vercel deployments without VITE_API_URL, /api rewrites to index.html,
 * so skipping avoids pointless network roundtrips and hanging requests.
 */
export const shouldTryBackendApi = () => {
  if (spaFallbackDetected) return false;
  if (Date.now() < apiUnavailableUntil) return false;

  const hasExplicitApiUrl = Boolean(import.meta.env.VITE_API_URL);
  if (!hasExplicitApiUrl && import.meta.env.PROD && typeof window !== 'undefined') {
    const host = window.location.hostname || '';
    if (host.endsWith('.vercel.app')) {
      return false;
    }
  }

  return true;
};

export const markBackendUnavailable = (permanent = false) => {
  if (permanent) {
    spaFallbackDetected = true;
  } else {
    apiUnavailableUntil = Date.now() + API_FAILURE_COOLDOWN_MS;
  }
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: API_TIMEOUT_MS,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  if (!shouldTryBackendApi()) {
    const err = new Error('Backend API unavailable in static deployment mode.');
    err.status = 503;
    return Promise.reject(err);
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    // Catch SPA routing fallback where Vercel returns index.html (string) for non-existent /api routes
    if (typeof response.data === 'string' && response.data.trim().toLowerCase().startsWith('<!doctype')) {
      markBackendUnavailable(true);
      const err = new Error('Backend API endpoint not available. Falling back to client data.');
      err.status = 503;
      return Promise.reject(err);
    }
    return response;
  },
  (error) => {
    const status = error.response?.status || error.status || 500;
    if (!error.response || status >= 502) {
      markBackendUnavailable(false);
    }
    const customError = {
      status,
      message: error.response?.data?.message || error.message || 'An unexpected error occurred',
      errors: error.response?.data?.errors || null,
    };
    return Promise.reject(customError);
  }
);

export default api;
