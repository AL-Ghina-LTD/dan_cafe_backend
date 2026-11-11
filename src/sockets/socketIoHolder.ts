import type { Server } from 'socket.io';

let socketIoServer: Server | null = null;

export function getSocketIoServer(): Server | null {
  return socketIoServer;
}

export function setSocketIoServer(server: Server | null): void {
  socketIoServer = server;
}
