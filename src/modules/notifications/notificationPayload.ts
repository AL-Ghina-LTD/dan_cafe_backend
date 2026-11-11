import type { NotificationCategory } from './notificationCategories';

export function buildFcmDataPayload(input: {
  type: NotificationCategory;
  event: string;
  entityType: string;
  orderId?: string | null;
  entityId?: string | null;
}): Record<string, string> {
  const data: Record<string, string> = {
    type: input.type,
    event: input.event,
    entityType: input.entityType,
  };
  if (input.orderId) {
    data.orderId = input.orderId;
  }
  if (input.entityId) {
    data.entityId = input.entityId;
  }
  return data;
}
