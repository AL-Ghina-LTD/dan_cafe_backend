import { getSocketIoServer } from './socketIoHolder';
import { branchRoomName, customerRoomName } from './socketRooms';
import {
  buildOrderSocketEventId,
  type OrderSocketEventName,
} from './orderSocketEvents';

export interface OrderRealtimePayload {
  eventId: string;
  event: OrderSocketEventName;
  orderId: string;
  organizationId: string;
  branchId: string;
  occurredAt: string;
}

export interface DispatchOrderSocketEventInput {
  organizationId: string;
  orderId: string;
  branchId: string;
  customerUserId: string;
  event: OrderSocketEventName;
  occurredAt?: Date;
}

type SocketIoGetter = () => ReturnType<typeof getSocketIoServer>;

let resolveSocketIoServer: SocketIoGetter = getSocketIoServer;

export function setOrderSocketIoGetterForTest(getter: SocketIoGetter): void {
  resolveSocketIoServer = getter;
}

export function resetOrderSocketIoGetterForTest(): void {
  resolveSocketIoServer = getSocketIoServer;
}

/** Best-effort broadcast to branch staff room and customer room (post-commit only). */
export function dispatchOrderSocketEvent(input: DispatchOrderSocketEventInput): void {
  const io = resolveSocketIoServer();
  if (!io) {
    return;
  }

  const occurredAt = (input.occurredAt ?? new Date()).toISOString();
  const payload: OrderRealtimePayload = {
    eventId: buildOrderSocketEventId(input.orderId, input.event),
    event: input.event,
    orderId: input.orderId,
    organizationId: input.organizationId,
    branchId: input.branchId,
    occurredAt,
  };

  const branchRoom = branchRoomName(input.organizationId, input.branchId);
  const customerRoom = customerRoomName(input.organizationId, input.customerUserId);

  try {
    io.to(branchRoom).emit(input.event, payload);
    io.to(customerRoom).emit(input.event, payload);
  } catch (error) {
    console.error('Order socket dispatch failed:', error);
  }
}
