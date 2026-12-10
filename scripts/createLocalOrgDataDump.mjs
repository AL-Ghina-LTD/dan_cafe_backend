/**
 * Data-only dump of business tables from local Docker Postgres → tmp/local_org_data.dump
 */
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BUSINESS_DATA_TABLES } from './businessDataTables.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const tmpDir = path.join(projectRoot, 'tmp');
mkdirSync(tmpDir, { recursive: true });
const dumpPath = path.join(tmpDir, 'local_org_data.dump');
const containerDump = '/tmp/local_org_data.dump';

const tableArgs = BUSINESS_DATA_TABLES.flatMap((table) => ['-t', table]);

const dump = spawnSync(
  'docker',
  [
    'exec',
    'dan_cafe_db',
    'pg_dump',
    '-U',
    'postgres',
    '-d',
    'dan_cafe',
    '--data-only',
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    ...tableArgs,
    '-f',
    containerDump,
  ],
  { stdio: 'inherit' },
);

if (dump.status !== 0) {
  process.exit(dump.status ?? 1);
}

const copy = spawnSync('docker', ['cp', `dan_cafe_db:${containerDump}`, dumpPath], {
  stdio: 'inherit',
});

if (copy.status !== 0) {
  process.exit(copy.status ?? 1);
}

console.log(
  JSON.stringify({
    action: 'local_org_dump_created',
    path: dumpPath,
    tables: BUSINESS_DATA_TABLES.length,
  }),
);