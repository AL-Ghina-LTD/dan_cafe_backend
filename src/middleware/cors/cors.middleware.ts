import cors from 'cors';
import type { CorsOptions } from 'cors';

const DEFAULT_ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'X-Organization-Slug',
  'ngrok-skip-browser-warning',
] as const;

/** Always permitted browser origins (ERP hosts + local Vite). */
const BUILT_IN_ALLOWED_ORIGINS = [
  'https://dane-cafe.web.app',
  'https://erp.dancafe.cloud',
  'http://localhost:5173',
] as const;

function mergeAllowedOrigins(explicit: string[]): string[] {
  return [...new Set([...BUILT_IN_ALLOWED_ORIGINS, ...explicit])];
}

function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw?.trim()) {
    return [];
  }
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function isLocalDevOrigin(origin: string): boolean {
  try {
    const { hostname, protocol } = new URL(origin);
    return (
      (protocol === 'http:' || protocol === 'https:') &&
      (hostname === 'localhost' || hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

function isNgrokOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return hostname.endsWith('.ngrok-free.app') || hostname.endsWith('.ngrok.app');
  } catch {
    return false;
  }
}

/** Vite dev server on LAN (e.g. http://192.168.1.8:5173). */
function isPrivateLanDevOrigin(origin: string): boolean {
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== 'http:' && protocol !== 'https:') {
      return false;
    }
    return (
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname)
    );
  } catch {
    return false;
  }
}

function isDevelopmentExtraBrowserOrigin(origin: string): boolean {
  return (
    isLocalDevOrigin(origin) ||
    isNgrokOrigin(origin) ||
    isPrivateLanDevOrigin(origin)
  );
}

function isDevelopmentCorsFallbackEnabled(): boolean {
  return process.env.NODE_ENV !== 'production';
}

export function createCorsOptions(): CorsOptions {
  const explicitOrigins = parseAllowedOrigins(process.env.CORS_ALLOWED_ORIGINS);

  const options: CorsOptions = {
    credentials: true,
    allowedHeaders: [...DEFAULT_ALLOWED_HEADERS],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  };

  if (explicitOrigins.length > 0) {
    const allowList = mergeAllowedOrigins(explicitOrigins);
    if (isDevelopmentCorsFallbackEnabled()) {
      options.origin = (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowList.includes(origin) || isDevelopmentExtraBrowserOrigin(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      };
    } else {
      options.origin = allowList;
    }
    return options;
  }

  if (isDevelopmentCorsFallbackEnabled()) {
    options.origin = (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (isDevelopmentExtraBrowserOrigin(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    };
    return options;
  }

  options.origin = [...BUILT_IN_ALLOWED_ORIGINS];
  return options;
}

export function createCorsMiddleware() {
  return cors(createCorsOptions());
}
