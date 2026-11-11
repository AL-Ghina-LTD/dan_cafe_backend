import {
  enqueueCustomerNotification,
  type OrganizationNotificationClient,
} from './enqueueCustomerNotification.service';
import {
  buildOrderNotificationIdempotencyKey,
  type OrderNotificationEvent,
} from './orderNotificationEvents';

export async function enqueueOrderCustomerNotification(input: {
  db: OrganizationNotificationClient;
  customerUserId: string;
  orderId: string;
  orderNumber: string | number;
  event: OrderNotificationEvent;
  now?: Date;
}): Promise<void> {
  const orderNumber = String(input.orderNumber);
  await enqueueCustomerNotification({
    organizationPrisma: input.db,
    customerUserId: input.customerUserId,
    idempotencyKey: buildOrderNotificationIdempotencyKey(input.orderId, input.event),
    category: 'order_management',
    event: input.event,
    entityType: 'order',
    entityId: input.orderId,
    orderId: input.orderId,
    templateParams: { orderNumber },
    now: input.now,
  });
}
