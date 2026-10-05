/**
 * Development-only slug header resolution (`X-Organization-Slug`).
 * Never enabled in production — even if the header is present.
 */
export function isDevelopmentSlugHeaderAllowed(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  if (process.env.TENANT_RESOLVER_MODE === 'slug-header') {
    return true;
  }
  return process.env.NODE_ENV === 'development';
}
