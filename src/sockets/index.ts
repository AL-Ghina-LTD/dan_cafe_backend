import type { Server as HttpServer } from 'node:http';

import { Server, type ServerOptions } from 'socket.io';

import { AuthConfigurationError } from '../modules/auth/otp/config';
import { AuthError } from '../modules/auth/errors';
import { createCorsOptions } from '../middleware/cors/cors.middleware';
import { TenantResolutionError } from '../tenant/errors';
import {
  assertAccessTokenMatchesTenant,
  resolveSocketTenant,
} from './socketOrganization';
import {
  readAccessTokenFromHandshake,
} from './socketHandshake';
import {
  requireSocketAccessToken,
  resolveSocketPrincipal,
} from './socketAuth';
import { buildAuthorizedSocketRooms } from './socketRooms';
import { joinAuthorizedRooms, registerSocketConnectionLifecycle } from './socketConnection';
import type { AuthenticatedSocketData } from './socketTypes';
import { getSocketIoServer, setSocketIoServer } from './socketIoHolder';

export interface SocketIoRuntimeOverrides {
  resolveSocketTenant?: typeof resolveSocketTenant;
  resolveSocketPrincipal?: typeof resolveSocketPrincipal;
}

let runtimeOverrides: SocketIoRuntimeOverrides = {};

/** Test-only: inject tenant/principal resolvers without hitting platform DB. */
export function setSocketIoRuntimeOverridesForTest(
  overrides: SocketIoRuntimeOverrides,
): void {
  runtimeOverrides = overrides;
}

export function resetSocketIoRuntimeOverridesForTest(): void {
  runtimeOverrides = {};
}

export async function resetSocketIoForTest(): Promise<void> {
  await closeSocketIo();
}

export { getSocketIoServer } from './socketIoHolder';

function mapMiddlewareErrorToConnectionError(error: unknown): Error {
  if (error instanceof AuthError) {
    return new Error(error.code);
  }
  if (error instanceof TenantResolutionError) {
    return new Error(error.code);
  }
  if (error instanceof AuthConfigurationError) {
    return new Error('AUTH_CONFIGURATION_ERROR');
  }
  return new Error('SOCKET_CONNECTION_REJECTED');
}

function buildSocketIoServerOptions(): Partial<ServerOptions> {
  const corsOptions = createCorsOptions();
  return {
    cors: {
      origin: corsOptions.origin,
      credentials: corsOptions.credentials,
      allowedHeaders: corsOptions.allowedHeaders,
    },
    serveClient: false,
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: false,
    },
  };
}

async function authenticateSocketConnection(socket: import('socket.io').Socket): Promise<void> {
  const token = readAccessTokenFromHandshake(socket.handshake);
  const verified = requireSocketAccessToken(token);
  const resolveTenantFn = runtimeOverrides.resolveSocketTenant ?? resolveSocketTenant;
  const tenant = await resolveTenantFn(socket.handshake);
  assertAccessTokenMatchesTenant(verified, tenant);

  const resolvePrincipalFn =
    runtimeOverrides.resolveSocketPrincipal ?? resolveSocketPrincipal;
  const principal = await resolvePrincipalFn(
    tenant.organizationPrisma,
    verified.userId,
  );

  const authorizedRooms = await buildAuthorizedSocketRooms(
    tenant.organizationId,
    tenant.organizationPrisma,
    principal,
  );

  const authData: AuthenticatedSocketData = {
    userId: verified.userId,
    organizationId: tenant.organizationId,
    organizationSlug: tenant.organizationSlug,
    principal,
    authorizedRooms,
  };

  socket.data = authData;
  await joinAuthorizedRooms(socket, authorizedRooms);
}

/** Attach Socket.IO to the existing HTTP server (idempotent). */
export function initializeSocketIo(httpServer: HttpServer): Server {
  const existing = getSocketIoServer();
  if (existing) {
    return existing;
  }

  const socketIoServer = new Server(httpServer, buildSocketIoServerOptions());
  setSocketIoServer(socketIoServer);

  socketIoServer.use((socket, next) => {
    void authenticateSocketConnection(socket)
      .then(() => next())
      .catch((error: unknown) => {
        next(mapMiddlewareErrorToConnectionError(error));
      });
  });

  socketIoServer.on('connection', (socket) => {
    registerSocketConnectionLifecycle(socket);
  });

  console.log('Socket.IO initialized');
  return socketIoServer;
}

export async function closeSocketIo(): Promise<void> {
  const instance = getSocketIoServer();
  if (!instance) {
    return;
  }
  setSocketIoServer(null);
  await new Promise<void>((resolve, reject) => {
    void instance.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      console.log('Socket.IO closed');
      resolve();
    });
  });
}
