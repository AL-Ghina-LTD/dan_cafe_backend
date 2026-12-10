/** Rewrite Render internal Postgres host to external SSL URL for local CLI access. */
export function externalRenderPostgresUrl(raw) {
  if (!raw?.trim()) {
    throw new Error('Database URL is required');
  }
  const normalized = raw.replace(/^postgresql:/, 'postgres:');
  const url = new URL(normalized);
  if (!url.hostname.endsWith('render.com')) {
    const region = process.env.RENDER_PG_REGION?.trim() || 'oregon';
    url.hostname = `${url.hostname}.${region}-postgres.render.com`;
  }
  url.searchParams.set('sslmode', 'require');
  return url.toString().replace(/^postgres:/, 'postgresql:');
}
