/**
 * Test business data restore on dan_cafe_migrate_verify (local isolated DB).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

import { BUSINESS_DATA_TABLES } from './businessDataTables.mjs';
import { pgRestoreConnectionString } from './pgRestoreConnectionString.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const dumpPath = path.join(projectRoot, 'tmp/local_org_data.dump');

const VERIFY_URL_HOST =
  process.env.VERIFY_DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:5433/dan_cafe_migrate_verify?schema=public';
const VERIFY_URL_DOCKER = pgRestoreConnectionString(
  process.env.VERIFY_DATABASE_URL_DOCKER ??
    'postgresql://postgres:postgres@host.docker.internal:5433/dan_cafe_migrate_verify',
);

const EXPECTED = { users: 15, orders: 111, branches: 4, products: 8, business_settings: 6 };

async function truncateBusiness(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `TRUNCATE TABLE ${BUSINESS_DATA_TABLES.join(', ')} RESTART IDENTITY CASCADE`,
    );
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
}

async function fkViolations(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const checks = [
      `SELECT count(*)::int AS c FROM order_items oi LEFT JOIN orders o ON o.id = oi.order_id WHERE o.id IS NULL`,
      `SELECT count(*)::int AS c FROM user_roles ur LEFT JOIN users u ON u.id = ur.user_id WHERE u.id IS NULL`,
      `SELECT count(*)::int AS c FROM loyalty_transactions lt LEFT JOIN users u ON u.id = lt.customer_user_id WHERE u.id IS NULL`,
    ];
    const out = [];
    for (const sql of checks) {
      const { rows } = await client.query(sql);
      out.push(rows[0].c);
    }
    return out;
  } finally {
    await client.end();
  }
}

async function counts(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const out = {};
    for (const table of Object.keys(EXPECTED)) {
      const { rows } = await client.query(`SELECT count(*)::int AS c FROM "${table}"`);
      out[table] = rows[0].c;
    }
    return out;
  } finally {
    await client.end();
  }
}

function runPgRestore(targetUrl, useDisableTriggers) {
  const args = [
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
    targetUrl,
    '/tmp/local_org_data.dump',
  ];
  if (useDisableTriggers) {
    args.splice(args.indexOf('--data-only') + 1, 0, '--disable-triggers');
  }
  return spawnSync('docker', args, { stdio: 'pipe', encoding: 'utf8' });
}

async function main() {
  if (!existsSync(dumpPath)) {
    throw new Error('Missing tmp/local_org_data.dump — run npm run db:dump:local');
  }

  await truncateBusiness(VERIFY_URL_HOST);
  const without = runPgRestore(VERIFY_URL_DOCKER, false);
  const withoutCounts = await counts(VERIFY_URL_HOST);

  await truncateBusiness(VERIFY_URL_HOST);
  const withTriggers = runPgRestore(VERIFY_URL_DOCKER, true);
  const withCounts = await counts(VERIFY_URL_HOST);
  const fk = await fkViolations(VERIFY_URL_HOST);

  const withoutOk = without.status === 0 && withoutCounts.orders === EXPECTED.orders;
  const withOk =
    withTriggers.status === 0 &&
    Object.entries(EXPECTED).every(([k, v]) => withCounts[k] === v) &&
    fk.every((n) => n === 0);

  console.log(
    JSON.stringify({
      action: 'restore_verification',
      withoutDisableTriggers: {
        exitCode: without.status,
        counts: withoutCounts,
        viableForProduction: withoutOk,
      },
      withDisableTriggers: {
        exitCode: withTriggers.status,
        counts: withCounts,
        fkOrphans: fk,
        viableForProduction: withOk,
      },
      recommendation:
        'Use disable-triggers fallback for this dump (circular FK orders/cup_reward_grants); verify on Render before production restore',
    }),
  );

  if (!withOk) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});