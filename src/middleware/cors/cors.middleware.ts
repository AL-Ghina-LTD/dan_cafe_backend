import cors from 'cors';
import type { CorsOptions } from 'cors';

const DEFAULT_ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'X-Organization-Slug',
  'ngrok-skip-browser-warning',
] as const;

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
    options.origin = explicitOrigins;
    return options;
  }

  if (isDevelopmentCorsFallbackEnabled()) {
    options.origin = (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (isLocalDevOrigin(origin) || isNgrokOrigin(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    };
    return options;
  }

  options.origin = false;
  return options;
}

export function createCorsMiddleware() {
  return cors(createCorsOptions());
}
