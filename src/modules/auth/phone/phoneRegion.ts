/**
 * Default phone region per organization (ISO 3166-1 alpha-2).
 * Dan Cafe uses SA today; override per org via env without hard-coding auth to one country.
 */
export function resolveDefaultPhoneRegion(organizationSlug: string): string {
  const normalizedSlug = organizationSlug.trim().toLowerCase();
  const envKey = `ORG_PHONE_DEFAULT_REGION_${normalizedSlug.replace(/-/g, '_').toUpperCase()}`;
  const byOrg = process.env[envKey];
  if (byOrg && byOrg.trim()) {
    return byOrg.trim().toUpperCase();
  }
  const globalDefault = process.env.DEFAULT_PHONE_REGION;
  if (globalDefault && globalDefault.trim()) {
    return globalDefault.trim().toUpperCase();
  }
  return 'SA';
}
