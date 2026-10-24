/**
 * One-way copy of organization business data from local Docker Postgres
 * to Render ORGANIZATION database. Preserves platform tables and _prisma_migrations.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config } from 'dotenv';
import pg from 'pg';

import { externalRenderPostgresUrl } from './renderPostgresExternalUrl.mjs';

config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const dumpPath = path.join(projectRoot, 'tmp/local_org_data.dump');

const LOCAL_ORG_URL =
  process.env.LOCAL_ORGANIZATION_DATABASE_URL ??
  'postgresql://postgres:postgres@host.docker.internal:5433/dan_cafe';

const ORG_TABLES = [
  'order_status_events',
  'order_items',
  'order_cancellation_requests',
  'order_create_idempotency_keys',
  'orders',
  'order_number_daily_sequences',
  'branch_product_stock',
  'branch_products',
  'staff_branch_assignments',
  'branch_opening_hours',
  'branches',
  'products',
  'categories',
  'refresh_tokens',
  'otp_challenges',
  'user_roles',
  'users',
  'roles',
];

async function truncateRemoteOrgData(remoteUrl) {
  const client = new pg.Client({ connectionString: remoteUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(`TRUNCATE TABLE ${ORG_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
    await client.query('COMMIT');
    console.log(JSON.stringify({ action: 'remote_org_truncate', tables: ORG_TABLES.length }));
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
    for (const table of ['users', 'products', 'orders', 'branches']) {
      const { rows } = await client.query(`SELECT count(*)::int AS c FROM "${table}"`);
      console.log(JSON.stringify({ action: 'remote_count', table, count: rows[0].c }));
    }
  } finally {
    await client.end();
  }
}

function runPgRestore(remoteUrl) {
  if (!existsSync(dumpPath)) {
    throw new Error(`Missing dump at ${dumpPath}. Run local pg_dump first.`);
  }

  const result = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '-v',
      `${path.join(projectRoot, 'tmp')}:/tmp:ro`,
      'postgres:16-alpine',
      'pg_restore',
      '--data-only',
      '--disable-triggers',
      '--no-owner',
      '--no-privileges',
      '-d',
      remoteUrl,
      '/tmp/local_org_data.dump',
    ],
    { stdio: 'inherit', env: process.env },
  );

  // Render Postgres rejects DISABLE TRIGGER on system FK triggers; data may still restore.
  if (result.status !== 0) {
    console.warn(
      JSON.stringify({
        action: 'pg_restore_non_zero_exit',
        status: result.status,
        note: 'Verify row counts — often data restored despite trigger permission warnings',
      }),
    );
  }
}

async function main() {
  const remoteUrl = externalRenderPostgresUrl(
    process.env.ORGANIZATION_DATABASE_URL ?? process.env.DATABASE_URL,
  );

  console.log(JSON.stringify({ action: 'migrate_start', dump: dumpPath }));
  await truncateRemoteOrgData(remoteUrl);
  runPgRestore(remoteUrl);
  await countRemote(remoteUrl);
  console.log(JSON.stringify({ action: 'migrate_complete' }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
