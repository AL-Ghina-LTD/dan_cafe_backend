import { dispatchOrderSocketEvent } from '../../sockets/dispatchOrderSocketEvent';
import type { OrderSocketEventName } from '../../sockets/orderSocketEvents';

export type OrderSocketAfterCommitInput = {
  organizationId: string;
  orderId: string;
  branchId: string;
  customerUserId: string;
  event: OrderSocketEventName;
  occurredAt?: Date;
};

/** Fire-and-forget post-commit socket delivery (never blocks or rolls back HTTP). */
export function emitOrderSocketAfterCommit(input: OrderSocketAfterCommitInput): void {
  try {
    dispatchOrderSocketEvent(input);
  } catch (error) {
    console.error('emitOrderSocketAfterCommit failed:', error);
  }
}
