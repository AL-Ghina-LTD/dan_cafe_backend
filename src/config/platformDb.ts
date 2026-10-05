import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client-platform';
import { Pool } from 'pg';

const connectionString = process.env.PLATFORM_DATABASE_URL;
if (!connectionString) {
  throw new Error('PLATFORM_DATABASE_URL is not set');
}

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);

const globalForPlatform = globalThis as typeof globalThis & {
  platformPrisma?: PrismaClient;
  platformPool?: Pool;
};

export const platformPool = globalForPlatform.platformPool ?? pool;
export const platformPrisma =
  globalForPlatform.platformPrisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== 'production') {
  globalForPlatform.platformPrisma = platformPrisma;
  globalForPlatform.platformPool = platformPool;
}

export async function disconnectPlatformPrisma(): Promise<void> {
  await platformPrisma.$disconnect();
  await platformPool.end();
}
