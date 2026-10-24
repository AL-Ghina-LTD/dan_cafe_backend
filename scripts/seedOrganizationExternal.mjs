/**
 * Run organization seed (roles + optional bootstrap ADMIN) against Render Postgres
 * from your machine. Uses ORGANIZATION_DATABASE_URL from .env and rewrites the
 * internal host (dpg-xxx-a) to the external SSL host (*.oregon-postgres.render.com).
 *
 * Requires ORGANIZATION_ADMIN_EMAIL / ORGANIZATION_ADMIN_PASSWORD in .env when
 * creating the first admin (idempotent).
 */
import { spawnSync } from 'node:child_process';
import { config } from 'dotenv';

import { externalRenderPostgresUrl } from './renderPostgresExternalUrl.mjs';

config();

const source = process.env.ORGANIZATION_DATABASE_URL ?? process.env.DATABASE_URL;
const orgUrl = externalRenderPostgresUrl(source);

const env = {
  ...process.env,
  ORGANIZATION_DATABASE_URL: orgUrl,
  DATABASE_URL: orgUrl,
};

const result = spawnSync('npm', ['run', 'prisma:seed:organization'], {
  env,
  stdio: 'inherit',
  shell: true,
});

process.exit(result.status ?? 1);
