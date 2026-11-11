import { ORDER_NOTIFICATION_EVENTS } from '../modules/notifications/orderNotificationEvents';

/** Real-time order events (align with FCM where applicable). */
export const ORDER_SOCKET_EVENTS = {
  placed: ORDER_NOTIFICATION_EVENTS.placed,
  branchAccepted: ORDER_NOTIFICATION_EVENTS.branchAccepted,
  branchDeclined: ORDER_NOTIFICATION_EVENTS.branchDeclined,
  branchTimeout: ORDER_NOTIFICATION_EVENTS.branchTimeout,
  preparing: ORDER_NOTIFICATION_EVENTS.preparing,
  ready: ORDER_NOTIFICATION_EVENTS.ready,
  completed: ORDER_NOTIFICATION_EVENTS.completed,
  cancelled: ORDER_NOTIFICATION_EVENTS.cancelled,
  cancellationRequested: 'order.cancellation_requested',
  cancellationRejected: 'order.cancellation_rejected',
} as const;

export type OrderSocketEventName =
  (typeof ORDER_SOCKET_EVENTS)[keyof typeof ORDER_SOCKET_EVENTS];

export const SOCKET_ORDER_EVENT_NAMES = [
  ORDER_SOCKET_EVENTS.placed,
  ORDER_SOCKET_EVENTS.branchAccepted,
  ORDER_SOCKET_EVENTS.branchDeclined,
  ORDER_SOCKET_EVENTS.preparing,
  ORDER_SOCKET_EVENTS.ready,
  ORDER_SOCKET_EVENTS.completed,
  ORDER_SOCKET_EVENTS.cancelled,
  ORDER_SOCKET_EVENTS.branchTimeout,
  ORDER_SOCKET_EVENTS.cancellationRequested,
  ORDER_SOCKET_EVENTS.cancellationRejected,
] as const;

export function buildOrderSocketEventId(
  orderId: string,
  event: OrderSocketEventName,
): string {
  const key = `order:${orderId}:${event}`;
  return key.length <= 191 ? key : key.slice(0, 191);
}
