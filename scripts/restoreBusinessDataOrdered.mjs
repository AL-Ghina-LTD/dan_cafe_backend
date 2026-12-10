/**
 * Copy business rows local → Render without superuser triggers.
 * Handles orders ↔ cup_reward_grants circular FK in two phases.
 */
import { config } from 'dotenv';
import pg from 'pg';

import { BUSINESS_DATA_TABLES } from './businessDataTables.mjs';
import { resolveRenderDatabaseUrl } from './resolveRenderDatabaseUrl.mjs';

config();

const LOCAL_URL =
  process.env.LOCAL_DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:5433/dan_cafe?schema=public';

const RESTORE_ORDER = [
  'roles',
  'users',
  'user_roles',
  'otp_challenges',
  'branches',
  'branch_opening_hours',
  'staff_branch_assignments',
  'categories',
  'products',
  'branch_products',
  'branch_product_stock',
  'business_settings',
  'business_configuration_audits',
  'organization_geofence_config',
  'customer_memberships',
  'customer_loyalty_wallets',
  'customer_device_tokens',
  'customer_notification_preferences',
  'customer_cup_reward_accounts',
  'dan_service_crops_pages',
  'dan_service_roasteries',
  'dan_service_roastery_hours',
  'dan_service_roastery_hours_display_lines',
  'dan_service_crops',
  'dan_service_corners',
  'dan_service_corner_choices',
  'dan_service_packages',
  'order_number_daily_sequences',
];

const AFTER_ORDERS_GRANTS = [
  'cup_reward_transactions',
  'loyalty_transactions',
  'order_items',
  'order_status_events',
  'order_cancellation_requests',
  'order_create_idempotency_keys',
  'dan_service_enquiries',
  'dan_service_enquiry_idempotency_keys',
  'customer_product_favourites',
  'notification_outbox',
];

async function tableExists(client, table) {
  const { rows } = await client.query(`SELECT to_regclass($1) AS oid`, [`public.${table}`]);
  return Boolean(rows[0]?.oid);
}

async function copyTable(local, remote, table, { transformRow } = {}) {
  if (!(await tableExists(local, table)) || !(await tableExists(remote, table))) {
    console.log(JSON.stringify({ action: 'copy_skipped', table }));
    return 0;
  }
  const { rows } = await local.query(`SELECT * FROM "${table}"`);
  if (rows.length === 0) {
    console.log(JSON.stringify({ action: 'copy_empty', table }));
    return 0;
  }
  const cols = Object.keys(rows[0]);
  const colList = cols.map((c) => `"${c}"`).join(', ');
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  const sql = `INSERT INTO "${table}" (${colList}) VALUES (${placeholders})`;

  let inserted = 0;
  for (const row of rows) {
    const payload = transformRow ? transformRow({ ...row }) : row;
    const values = cols.map((c) => payload[c]);
    try {
      const result = await remote.query(sql, values);
      inserted += result.rowCount ?? 0;
    } catch (error) {
      console.error(JSON.stringify({ action: 'copy_row_failed', table, message: error.message }));
      throw error;
    }
  }
  console.log(JSON.stringify({ action: 'copy_done', table, rows: rows.length, inserted }));
  return rows.length;
}

async function copyRefreshTokensPhase(local, remote) {
  const { rows } = await local.query(`SELECT * FROM refresh_tokens`);
  const links = [];
  for (const row of rows) {
    if (row.replaced_by_token_id) {
      links.push({ id: row.id, replacedBy: row.replaced_by_token_id });
    }
    const payload = { ...row, replaced_by_token_id: null };
    const cols = Object.keys(payload);
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
    await remote.query(
      `INSERT INTO refresh_tokens (${colList}) VALUES (${placeholders})`,
      cols.map((c) => payload[c]),
    );
  }
  for (const { id, replacedBy } of links) {
    await remote.query(`UPDATE refresh_tokens SET replaced_by_token_id = $1 WHERE id = $2`, [
      replacedBy,
      id,
    ]);
  }
  console.log(JSON.stringify({ action: 'copy_done', table: 'refresh_tokens', rows: rows.length }));
}

async function copyOrdersPhase(local, remote) {
  const { rows } = await local.query(`SELECT * FROM orders`);
  const grantLinks = [];
  let inserted = 0;
  for (const row of rows) {
    if (row.cup_reward_grant_id) {
      grantLinks.push({ orderId: row.id, grantId: row.cup_reward_grant_id });
    }
    const payload = { ...row, cup_reward_grant_id: null };
    const cols = Object.keys(payload);
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
    await remote.query(
      `INSERT INTO orders (${colList}) VALUES (${placeholders})`,
      cols.map((c) => payload[c]),
    );
    inserted += 1;
  }
  console.log(JSON.stringify({ action: 'copy_done', table: 'orders', rows: rows.length, inserted }));
  return grantLinks;
}

async function applyOrderGrantLinks(remote, links) {
  for (const { orderId, grantId } of links) {
    await remote.query(`UPDATE orders SET cup_reward_grant_id = $1 WHERE id = $2`, [grantId, orderId]);
  }
  console.log(JSON.stringify({ action: 'orders_grant_links_applied', count: links.length }));
}

async function truncateRemote(remote) {
  await remote.query(
    `TRUNCATE TABLE ${BUSINESS_DATA_TABLES.join(', ')} RESTART IDENTITY CASCADE`,
  );
  console.log(JSON.stringify({ action: 'remote_truncate', tables: BUSINESS_DATA_TABLES.length }));
}

async function main() {
  const useRender = process.argv.includes('--render');
  if (!useRender) {
    throw new Error('Pass --render to target Render DATABASE_URL');
  }

  const local = new pg.Client({ connectionString: LOCAL_URL });
  const remote = new pg.Client({ connectionString: resolveRenderDatabaseUrl() });
  await local.connect();
  await remote.connect();

  try {
    await remote.query('BEGIN');
    await truncateRemote(remote);

    for (const table of RESTORE_ORDER) {
      await copyTable(local, remote, table);
    }

    await copyRefreshTokensPhase(local, remote);

    const grantLinks = await copyOrdersPhase(local, remote);
    await copyTable(local, remote, 'cup_reward_grants');
    await applyOrderGrantLinks(remote, grantLinks);

    for (const table of AFTER_ORDERS_GRANTS) {
      await copyTable(local, remote, table);
    }

    await remote.query('COMMIT');
    console.log(JSON.stringify({ action: 'restore_ordered_complete' }));
  } catch (error) {
    await remote.query('ROLLBACK');
    throw error;
  } finally {
    await local.end();
    await remote.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});