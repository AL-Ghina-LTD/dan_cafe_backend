/**
 * One-way copy of business data from local Docker Postgres to Render DATABASE_URL.
 * Does NOT touch organizations, organization_domains, or _prisma_migrations.
 *
 * WARNING: Truncates listed business tables on the REMOTE database before restore.
 * Do not run against production until you intend to replace remote business data.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config } from 'dotenv';
import pg from 'pg';

import { BUSINESS_DATA_TABLES } from './businessDataTables.mjs';
import { externalRenderPostgresUrl } from './renderPostgresExternalUrl.mjs';
import { resolveRenderDatabaseUrl } from './resolveRenderDatabaseUrl.mjs';
import { pgRestoreConnectionString } from './pgRestoreConnectionString.mjs';

config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const dumpPath = path.join(projectRoot, 'tmp/local_org_data.dump');

async function truncateRemoteBusinessData(remoteUrl) {
  const client = new pg.Client({ connectionString: remoteUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `TRUNCATE TABLE ${BUSINESS_DATA_TABLES.join(', ')} RESTART IDENTITY CASCADE`,
    );
    await client.query('COMMIT');
    console.log(
      JSON.stringify({ action: 'remote_business_truncate', tables: BUSINESS_DATA_TABLES.length }),
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

async function countRemote(remoteUrl) {
  const client = new pg.Client({ connectionString: remoteUrl });
  await client.connect();
  try {
    for (const table of [
      'users',
      'products',
      'orders',
      'branches',
      'business_settings',
      'customer_loyalty_wallets',
      'dan_service_enquiries',
    ]) {
      const { rows } = await client.query(`SELECT count(*)::int AS c FROM "${table}"`);
      console.log(JSON.stringify({ action: 'remote_count', table, count: rows[0].c }));
    }
  } finally {
    await client.end();
  }
}

function runPgRestore(remoteUrl) {
  if (!existsSync(dumpPath)) {
    throw new Error(`Missing dump at ${dumpPath}. Run: node scripts/createLocalOrgDataDump.mjs`);
  }

  const baseArgs = [
    'run',
    '--rm',
    '-v',
    `${path.join(projectRoot, 'tmp')}:/tmp:ro`,
    'postgres:16-alpine',
    'pg_restore',
    '--data-only',
    '--no-owner',
    '--no-privileges',
    '-d',
    remoteUrl,
    '/tmp/local_org_data.dump',
  ];

  const restoreTarget = pgRestoreConnectionString(remoteUrl);
  baseArgs[baseArgs.indexOf(remoteUrl)] = restoreTarget;

  let result = spawnSync('docker', baseArgs, { stdio: 'inherit', env: process.env });
  let mode = 'no_disable_triggers';

  if (result.status !== 0) {
    mode = 'disable_triggers_fallback';
    const withTriggers = [...baseArgs];
    withTriggers.splice(withTriggers.indexOf('--data-only') + 1, 0, '--disable-triggers', '--single-transaction');
    result = spawnSync('docker', withTriggers, { stdio: 'inherit', env: process.env });
  }

  if (result.status !== 0) {
    console.error(JSON.stringify({ action: 'pg_restore_failed', status: result.status, mode }));
    process.exit(result.status ?? 1);
  }

  console.log(JSON.stringify({ action: 'pg_restore_ok', mode }));
}

async function main() {
  const useRenderFlag = process.argv.includes('--render');
  const raw = useRenderFlag
    ? resolveRenderDatabaseUrl()
    : (process.env.DATABASE_URL ?? process.env.ORGANIZATION_DATABASE_URL);
  if (!raw?.trim()) {
    throw new Error('Set DATABASE_URL or pass --render with RENDER_DATABASE_URL / .env Prod URL');
  }

  const remoteUrl =
    raw.includes('dpg-') || raw.includes('render.com')
      ? raw.includes('render.com')
        ? raw
        : externalRenderPostgresUrl(raw)
      : raw;

  console.log(JSON.stringify({ action: 'migrate_start', dump: dumpPath }));
  await truncateRemoteBusinessData(remoteUrl);
  runPgRestore(remoteUrl);
  await countRemote(remoteUrl);
  console.log(JSON.stringify({ action: 'migrate_complete' }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});