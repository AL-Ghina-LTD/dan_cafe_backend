/**
 * Read-only snapshot before `prisma migrate deploy` — does not modify data.
 */
import { config } from 'dotenv';
import pg from 'pg';

import { externalRenderPostgresUrl } from './renderPostgresExternalUrl.mjs';
import { resolveRenderDatabaseUrl } from './resolveRenderDatabaseUrl.mjs';

config();

const useRender = process.argv.includes('--render');
const rawUrl = useRender
  ? resolveRenderDatabaseUrl()
  : (process.env.DATABASE_URL ?? process.env.ORGANIZATION_DATABASE_URL);
if (!rawUrl?.trim()) {
  console.error(useRender ? 'Set RENDER_DATABASE_URL or Prod URL in .env comment' : 'Set DATABASE_URL');
  process.exit(1);
}

function normalizeRenderUrl(connectionString) {
  if (connectionString.includes('.render.com')) {
    return connectionString;
  }
  if (connectionString.includes('dpg-')) {
    return externalRenderPostgresUrl(connectionString);
  }
  return connectionString;
}

const url = useRender || rawUrl.includes('dpg-') ? normalizeRenderUrl(rawUrl) : rawUrl;
const client = new pg.Client({ connectionString: url });

const SAMPLE_TABLES = [
  '_prisma_migrations',
  'organizations',
  'organization_domains',
  'users',
  'products',
  'orders',
  'branches',
];

async function main() {
  await client.connect();
  const snapshot = { databaseUrlHost: new URL(url.replace(/^postgresql:/, 'postgres:')).hostname };

  for (const table of SAMPLE_TABLES) {
    const reg = await client.query(`SELECT to_regclass($1) AS oid`, [`public.${table}`]);
    if (!reg.rows[0]?.oid) {
      snapshot[table] = { exists: false };
      continue;
    }
    const { rows } = await client.query(`SELECT count(*)::bigint AS c FROM "${table}"`);
    snapshot[table] = { exists: true, rowCount: rows[0].c };
  }

  if (snapshot._prisma_migrations?.exists) {
    const { rows } = await client.query(
      `SELECT migration_name, finished_at IS NOT NULL AS applied FROM _prisma_migrations ORDER BY started_at`,
    );
    snapshot.appliedMigrations = rows;
  }

  console.log(JSON.stringify({ action: 'database_status', snapshot }, null, 2));
  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});