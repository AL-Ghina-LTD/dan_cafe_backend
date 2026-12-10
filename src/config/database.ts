import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client-organization';
import { Pool } from 'pg';

function resolveDatabaseUrl(): string {
  const url = process.env.DATABASE_URL ?? process.env.ORGANIZATION_DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL must be set');
  }
  return url;
}

const connectionString = resolveDatabaseUrl();
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);

type GlobalPrisma = {
  prisma?: PrismaClient;
};

const globalForPrisma = globalThis as unknown as GlobalPrisma;

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
  await pool.end();
}