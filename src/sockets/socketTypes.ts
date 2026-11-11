import type { StaffAuthorizationContext } from '../middleware/authorization/loadStaffAuthorization';

export type SocketPrincipalKind = 'staff' | 'customer';

export interface SocketCustomerPrincipal {
  kind: 'customer';
  userId: string;
}

export interface SocketStaffPrincipal {
  kind: 'staff';
  userId: string;
  staff: StaffAuthorizationContext;
}

export type SocketPrincipal = SocketCustomerPrincipal | SocketStaffPrincipal;

/** Attached to Socket.IO `socket.data` after authentication. */
export interface AuthenticatedSocketData {
  userId: string;
  organizationId: string;
  organizationSlug: string;
  principal: SocketPrincipal;
  authorizedRooms: readonly string[];
}
