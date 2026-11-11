import type { Socket } from 'socket.io';

import type { AuthenticatedSocketData } from './socketTypes';

export function registerSocketConnectionLifecycle(socket: Socket): void {
  const auth = socket.data as AuthenticatedSocketData;
  const principalLabel = auth.principal.kind;

  console.log(
    `Socket connected user=${auth.userId} org=${auth.organizationSlug} principal=${principalLabel} rooms=${auth.authorizedRooms.length}`,
  );

  socket.on('disconnect', (reason) => {
    console.log(
      `Socket disconnected user=${auth.userId} org=${auth.organizationSlug} principal=${principalLabel} reason=${reason}`,
    );
  });

  socket.on('join', () => {
    socket.disconnect(true);
  });

  socket.on('join_room', () => {
    socket.disconnect(true);
  });
}

export async function joinAuthorizedRooms(socket: Socket, roomNames: readonly string[]): Promise<void> {
  if (roomNames.length === 0) {
    return;
  }
  await socket.join([...roomNames]);
}
