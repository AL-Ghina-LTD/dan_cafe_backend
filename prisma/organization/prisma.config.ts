import 'dotenv/config';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

const projectRoot = process.cwd();

function organizationDatabaseUrl(): string {
  const url = process.env.ORGANIZATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error('ORGANIZATION_DATABASE_URL or DATABASE_URL must be set for organization Prisma');
  }
  return url;
}

export default defineConfig({
  schema: path.join(projectRoot, 'prisma/organization/schema.prisma'),
  migrations: {
    path: path.join(projectRoot, 'prisma/organization/migrations'),
  },
  datasource: {
    url: organizationDatabaseUrl(),
  },
});
