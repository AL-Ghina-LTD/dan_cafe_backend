const HOSTNAME_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/**
 * Lowercase, trim, strip trailing dot, strip port if present.
 * Returns null when the value is not a safe hostname label sequence.
 */
export function normalizeHostname(raw: string): string | null {
  let value = raw.trim().toLowerCase();
  if (!value) {
    return null;
  }
  if (value.endsWith('.')) {
    value = value.slice(0, -1);
  }
  const colonIndex = value.indexOf(':');
  if (colonIndex !== -1) {
    value = value.slice(0, colonIndex);
  }
  if (!value || value.length > 255 || !HOSTNAME_PATTERN.test(value)) {
    return null;
  }
  return value;
}

/** Express-derived hostname (respects `trust proxy` when configured). */
export function getTrustedRequestHostname(hostHeader?: string): string | null {
  if (!hostHeader || typeof hostHeader !== 'string') {
    return null;
  }
  const first = hostHeader.split(',')[0]?.trim();
  if (!first) {
    return null;
  }
  return normalizeHostname(first);
}
