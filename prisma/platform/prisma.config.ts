import 'dotenv/config';
import path from 'node:path';
import { defineConfig, env } from 'prisma/config';

const projectRoot = process.cwd();

export default defineConfig({
  schema: path.join(projectRoot, 'prisma/platform/schema.prisma'),
  migrations: {
    path: path.join(projectRoot, 'prisma/platform/migrations'),
    seed: 'ts-node prisma/platform/seed.ts',
  },
  datasource: {
    url: env('PLATFORM_DATABASE_URL'),
  },
});
