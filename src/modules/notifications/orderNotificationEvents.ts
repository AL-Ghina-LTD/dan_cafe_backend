export const ORDER_NOTIFICATION_EVENTS = {
  placed: 'order.placed',
  branchAccepted: 'order.branch_accepted',
  branchDeclined: 'order.branch_declined',
  preparing: 'order.preparing',
  ready: 'order.ready',
  completed: 'order.completed',
  cancelled: 'order.cancelled',
  branchTimeout: 'order.branch_timeout',
} as const;

export type OrderNotificationEvent =
  (typeof ORDER_NOTIFICATION_EVENTS)[keyof typeof ORDER_NOTIFICATION_EVENTS];

export function buildOrderNotificationIdempotencyKey(
  orderId: string,
  event: OrderNotificationEvent,
): string {
  const key = `order:${orderId}:${event}`;
  return key.length <= 191 ? key : key.slice(0, 191);
}
