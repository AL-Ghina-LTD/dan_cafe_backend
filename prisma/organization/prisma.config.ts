import 'dotenv/config';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

const projectRoot = process.cwd();

function databaseUrl(): string {
  const url = process.env.DATABASE_URL ?? process.env.ORGANIZATION_DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL must be set for Prisma');
  }
  return url;
}

export default defineConfig({
  schema: path.join(projectRoot, 'prisma/organization/schema.prisma'),
  migrations: {
    path: path.join(projectRoot, 'prisma/organization/migrations'),
    seed: 'ts-node prisma/organization/seed.ts',
  },
  datasource: {
    url: databaseUrl(),
  },
});
