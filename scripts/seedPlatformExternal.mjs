import { spawnSync } from 'node:child_process';
import { config } from 'dotenv';

import { externalRenderPostgresUrl } from './renderPostgresExternalUrl.mjs';

config();

const source = process.env.PLATFORM_DATABASE_URL;
if (!source?.trim()) {
  console.error('Set PLATFORM_DATABASE_URL in .env');
  process.exit(1);
}

const platformUrl = externalRenderPostgresUrl(source);

const result = spawnSync('npm', ['run', 'prisma:seed:platform'], {
  env: { ...process.env, PLATFORM_DATABASE_URL: platformUrl },
  stdio: 'inherit',
  shell: true,
});

process.exit(result.status ?? 1);
