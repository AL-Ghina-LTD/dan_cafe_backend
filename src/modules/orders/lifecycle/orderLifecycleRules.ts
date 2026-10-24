import {
  BranchAcceptanceStatus,
  CancellationRequestStatus,
  OrderStatus,
  PaymentStatus,
  type Order,
  type OrderCancellationRequest,
} from '@prisma/client-organization';

import { ORDER_DIRECT_CANCEL_WINDOW_MS } from './constants';

export function isOrderStatusTerminal(status: OrderStatus): boolean {
  return status === OrderStatus.CANCELLED || status === OrderStatus.COMPLETED;
}

export function isBranchIntakeTerminal(branchAcceptanceStatus: BranchAcceptanceStatus): boolean {
  return (
    branchAcceptanceStatus === BranchAcceptanceStatus.DECLINED ||
    branchAcceptanceStatus === BranchAcceptanceStatus.TIMED_OUT
  );
}

export function isWithinDirectCancelWindow(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() <= ORDER_DIRECT_CANCEL_WINDOW_MS;
}

export function canCustomerDirectCancel(
  order: Order,
  now: Date,
  cancellationRequest: OrderCancellationRequest | null,
): boolean {
  if (order.paymentStatus !== PaymentStatus.PAID) {
    return false;
  }
  if (isOrderStatusTerminal(order.status)) {
    return false;
  }
  if (isBranchIntakeTerminal(order.branchAcceptanceStatus)) {
    return false;
  }
  if (cancellationRequest) {
    return false;
  }
  return isWithinDirectCancelWindow(order.createdAt, now);
}

export function canCustomerRequestCancellation(
  order: Order,
  now: Date,
  cancellationRequest: OrderCancellationRequest | null,
): boolean {
  if (order.paymentStatus !== PaymentStatus.PAID) {
    return false;
  }
  if (isOrderStatusTerminal(order.status)) {
    return false;
  }
  if (isBranchIntakeTerminal(order.branchAcceptanceStatus)) {
    return false;
  }
  if (cancellationRequest) {
    return false;
  }
  if (isWithinDirectCancelWindow(order.createdAt, now)) {
    return false;
  }
  return true;
}

export function canStaffAcceptOrder(order: Order, now: Date): boolean {
  if (order.paymentStatus !== PaymentStatus.PAID) {
    return false;
  }
  if (order.status === OrderStatus.CANCELLED) {
    return false;
  }
  if (order.branchAcceptanceStatus === BranchAcceptanceStatus.ACCEPTED) {
    return false;
  }
  if (isBranchIntakeTerminal(order.branchAcceptanceStatus)) {
    return false;
  }
  if (
    order.branchAcceptanceStatus === BranchAcceptanceStatus.AWAITING_RESPONSE &&
    order.branchResponseDeadlineAt &&
    order.branchResponseDeadlineAt <= now
  ) {
    return false;
  }
  return order.branchAcceptanceStatus === BranchAcceptanceStatus.AWAITING_RESPONSE;
}

export function canStaffDeclineOrder(order: Order, now: Date): boolean {
  return canStaffAcceptOrder(order, now);
}

export function isFulfillmentProgressEligible(order: Order): boolean {
  if (order.branchAcceptanceStatus !== BranchAcceptanceStatus.ACCEPTED) {
    return false;
  }
  if (isOrderStatusTerminal(order.status)) {
    return false;
  }
  if (isBranchIntakeTerminal(order.branchAcceptanceStatus)) {
    return false;
  }
  return (
    order.status === OrderStatus.CONFIRMED ||
    order.status === OrderStatus.PREPARING ||
    order.status === OrderStatus.READY
  );
}

export function requiredFromStatusForFulfillmentTarget(
  targetStatus: OrderStatus,
): OrderStatus | null {
  switch (targetStatus) {
    case OrderStatus.PREPARING:
      return OrderStatus.CONFIRMED;
    case OrderStatus.READY:
      return OrderStatus.PREPARING;
    case OrderStatus.COMPLETED:
      return OrderStatus.READY;
    default:
      return null;
  }
}

export function canStartPreparing(order: Order): boolean {
  return isFulfillmentProgressEligible(order) && order.status === OrderStatus.CONFIRMED;
}

export function canMarkReady(order: Order): boolean {
  return isFulfillmentProgressEligible(order) && order.status === OrderStatus.PREPARING;
}

export function canCompleteFulfillment(order: Order): boolean {
  return isFulfillmentProgressEligible(order) && order.status === OrderStatus.READY;
}

export function canStaffReviewCancellationPending(
  order: Order,
  cancellationRequest: OrderCancellationRequest | null,
): boolean {
  if (!cancellationRequest || cancellationRequest.status !== CancellationRequestStatus.PENDING) {
    return false;
  }
  if (isOrderStatusTerminal(order.status)) {
    return false;
  }
  if (isBranchIntakeTerminal(order.branchAcceptanceStatus)) {
    return false;
  }
  return order.paymentStatus === PaymentStatus.PAID;
}
