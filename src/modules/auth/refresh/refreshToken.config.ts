const SECOND = 1000;
const DEFAULT_REFRESH_TTL_SECONDS = 2_592_000; // 30 days

export function getRefreshTokenTtlSeconds(): number {
  const raw = process.env.REFRESH_TOKEN_TTL_SECONDS;
  if (!raw) {
    return DEFAULT_REFRESH_TTL_SECONDS;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_REFRESH_TTL_SECONDS;
}

export function getRefreshTokenTtlMs(): number {
  return getRefreshTokenTtlSeconds() * SECOND;
}
