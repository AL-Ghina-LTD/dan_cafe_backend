import { config } from 'dotenv';
import pg from 'pg';

import { resolveRenderDatabaseUrl } from './resolveRenderDatabaseUrl.mjs';

config();

const LOCAL_URL =
  process.env.DATABASE_URL ??
  process.env.ORGANIZATION_DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:5433/dan_cafe?schema=public';

const TABLES = [
  'users',
  'branches',
  'products',
  'orders',
  'business_settings',
  'customer_loyalty_wallets',
  'loyalty_transactions',
  'customer_cup_reward_accounts',
  'dan_service_enquiries',
  'organizations',
  'organization_domains',
];

async function tableCounts(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const out = {};
  try {
    for (const table of TABLES) {
      const reg = await client.query(`SELECT to_regclass($1) AS oid`, [`public.${table}`]);
      if (!reg.rows[0]?.oid) {
        out[table] = null;
        continue;
      }
      const { rows } = await client.query(`SELECT count(*)::int AS c FROM "${table}"`);
      out[table] = rows[0].c;
    }
  } finally {
    await client.end();
  }
  return out;
}

async function main() {
  const renderUrl = resolveRenderDatabaseUrl();
  const [local, render] = await Promise.all([tableCounts(LOCAL_URL), tableCounts(renderUrl)]);
  const diff = {};
  for (const table of TABLES) {
    diff[table] = { local: local[table], render: render[table] };
  }
  console.log(JSON.stringify({ action: 'count_compare', diff }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});