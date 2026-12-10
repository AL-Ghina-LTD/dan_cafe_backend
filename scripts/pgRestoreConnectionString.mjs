/** pg_restore/libpq rejects Prisma-style `schema` query params — keep sslmode only. */
export function pgRestoreConnectionString(connectionString) {
  const normalized = connectionString.replace(/^postgresql:/, 'postgres:');
  const url = new URL(normalized);
  const sslmode = url.searchParams.get('sslmode');
  url.search = sslmode ? `?sslmode=${sslmode}` : '';
  return url.toString().replace(/^postgres:/, 'postgresql:');
}