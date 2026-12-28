import { getSocketIoServer } from '../../sockets/socketIoHolder';
import { customerRoomName } from '../../sockets/socketRooms';

/** Closes live connections of revoked developer accounts. Call after the transaction commits. */
export function disconnectDeveloperSockets(organizationId: string, userIds: string[]): void {
  const io = getSocketIoServer();
  for (const userId of userIds) {
    io?.in(customerRoomName(organizationId, userId)).disconnectSockets(true);
  }
}
