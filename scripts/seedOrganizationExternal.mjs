/**
 * Run database seed against Render Postgres from your machine.
 * Rewrites internal host (dpg-xxx-a) to external SSL (*.oregon-postgres.render.com).
 */
import { spawnSync } from 'node:child_process';
import { config } from 'dotenv';

import { externalRenderPostgresUrl } from './renderPostgresExternalUrl.mjs';
import { resolveRenderDatabaseUrl } from './resolveRenderDatabaseUrl.mjs';

config();

const useRender = process.argv.includes('--render');
const source = useRender
  ? resolveRenderDatabaseUrl()
  : (process.env.DATABASE_URL ?? process.env.ORGANIZATION_DATABASE_URL);
const dbUrl =
  source?.includes('dpg-') || source?.includes('render.com')
    ? source.includes('render.com')
      ? source
      : externalRenderPostgresUrl(source)
    : source;

if (!dbUrl?.trim()) {
  console.error('Set DATABASE_URL in .env');
  process.exit(1);
}

const env = {
  ...process.env,
  DATABASE_URL: dbUrl,
  ORGANIZATION_DATABASE_URL: dbUrl,
};

const result = spawnSync('npm', ['run', 'prisma:seed'], {
  env,
  stdio: 'inherit',
  shell: true,
});

process.exit(result.status ?? 1);