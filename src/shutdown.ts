import type { Server } from 'node:http';

import { disconnectPlatformPrisma } from './config/platformDb';
import { organizationPrismaRegistry } from './tenant/tenantRegistry';

let shuttingDown = false;

export function registerGracefulShutdown(server: Server): void {
  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down...`);

    server.close(async () => {
      try {
        await organizationPrismaRegistry.disconnectAll();
        await disconnectPlatformPrisma();
        console.log('Database connections closed');
        process.exit(0);
      } catch (error) {
        console.error('Error during shutdown:', error);
        process.exit(1);
      }
    });

    setTimeout(() => {
      console.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}
