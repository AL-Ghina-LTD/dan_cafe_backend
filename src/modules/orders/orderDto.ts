import type {
  Order,
  OrderCancellationRequest,
  OrderItem,
  OrderStatusEvent,
} from '@prisma/client-organization';

import {
  canCustomerDirectCancel,
  canCustomerRequestCancellation,
  canStaffAcceptOrder,
  canStaffDeclineOrder,
  canStaffReviewCancellationPending,
  canCompleteFulfillment,
  canMarkReady,
  canStartPreparing,
} from './lifecycle/orderLifecycleRules';
import { minorUnitsToMoneyString } from './money';

export type OrderItemPublic = {
  id: string;
  productId: string;
  productCode: string;
  productNameEn: string;
  productNameAr: string;
  unitPrice: string;
  quantity: number;
  lineTotal: string;
  sortOrder: number;
};

export type OrderStatusEventPublic = {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorUserId: string | null;
  actorRoleKey: string | null;
  note: string | null;
  createdAt: string;
};

export type OrderCancellationRequestPublic = {
  id: string;
  status: string;
  requestedReason: string | null;
  requestedAt: string;
  reviewedAt: string | null;
};

export type OrderCancellationRequestAdminPublic = OrderCancellationRequestPublic & {
  reviewNote: string | null;
  reviewedByUserId: string | null;
};

export type OrderPublic = {
  id: string;
  orderNumber: string;
  branchId: string;
  status: string;
  paymentStatus: string;
  branchAcceptanceStatus: string;
  branchResponseDeadlineAt: string | null;
  branchAcceptedAt: string | null;
  branchDeclinedAt: string | null;
  branchResponseMissedAt: string | null;
  cancelledAt: string | null;
  currencyCode: string;
  subtotal: string;
  total: string;
  loyaltyPointsRedeemed: number;
  loyaltyDiscount: string;
  cupRewardUsed: boolean;
  cupRewardDiscount: string;
  cupRewardProductId: string | null;
  cupRewardProductNameEn: string | null;
  cupRewardProductNameAr: string | null;
  cupRewardOrderItemId: string | null;
  pickupAt: string;
  branchTimezone: string;
  branchCode: string;
  branchNameEn: string;
  branchNameAr: string;
  customerNote: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemPublic[];
  statusEvents: OrderStatusEventPublic[];
};

export type OrderCustomerPublic = OrderPublic & {
  cancellationRequest: OrderCancellationRequestPublic | null;
  canCancelDirectly: boolean;
  canRequestCancellation: boolean;
};

export type OrderAdminPublic = OrderPublic & {
  cancellationRequest: OrderCancellationRequestAdminPublic | null;
  canAccept: boolean;
  canDecline: boolean;
  canApproveCancellation: boolean;
  canRejectCancellation: boolean;
  canStartPreparing: boolean;
  canMarkReady: boolean;
  canComplete: boolean;
  /** Points earned on completion (from EARN ledger), when order is COMPLETED */
  loyaltyPointsEarned?: number | null;
};

export type OrderDetailRow = Order & {
  items: OrderItem[];
  statusEvents: OrderStatusEvent[];
  cancellationRequest: OrderCancellationRequest | null;
};

export function toOrderItemPublic(row: OrderItem): OrderItemPublic {
  return {
    id: row.id,
    productId: row.productId,
    productCode: row.productCode,
    productNameEn: row.productNameEn,
    productNameAr: row.productNameAr,
    unitPrice: minorUnitsToMoneyString(row.unitPriceAmountMinor),
    quantity: row.quantity,
    lineTotal: minorUnitsToMoneyString(row.lineTotalAmountMinor),
    sortOrder: row.sortOrder,
  };
}

export function toOrderStatusEventPublic(row: OrderStatusEvent): OrderStatusEventPublic {
  return {
    id: row.id,
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    actorUserId: row.actorUserId,
    actorRoleKey: row.actorRoleKey,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

function toCancellationRequestPublic(
  row: OrderCancellationRequest | null,
): OrderCancellationRequestPublic | null {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    status: row.status,
    requestedReason: row.requestedReason,
    requestedAt: row.requestedAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

function toCancellationRequestAdminPublic(
  row: OrderCancellationRequest | null,
): OrderCancellationRequestAdminPublic | null {
  if (!row) {
    return null;
  }
  return {
    ...toCancellationRequestPublic(row)!,
    reviewNote: row.reviewNote,
    reviewedByUserId: row.reviewedByUserId,
  };
}

export function toOrderPublic(order: OrderDetailRow): OrderPublic {
  const items = [...order.items].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime(),
  );
  const statusEvents = [...order.statusEvents].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    branchId: order.branchId,
    status: order.status,
    paymentStatus: order.paymentStatus,
    branchAcceptanceStatus: order.branchAcceptanceStatus,
    branchResponseDeadlineAt: order.branchResponseDeadlineAt?.toISOString() ?? null,
    branchAcceptedAt: order.branchAcceptedAt?.toISOString() ?? null,
    branchDeclinedAt: order.branchDeclinedAt?.toISOString() ?? null,
    branchResponseMissedAt: order.branchResponseMissedAt?.toISOString() ?? null,
    cancelledAt: order.cancelledAt?.toISOString() ?? null,
    currencyCode: order.currencyCode,
    subtotal: minorUnitsToMoneyString(order.subtotalAmountMinor),
    total: minorUnitsToMoneyString(order.totalAmountMinor),
    loyaltyPointsRedeemed: order.loyaltyPointsRedeemed ?? 0,
    loyaltyDiscount: minorUnitsToMoneyString(order.loyaltyDiscountMinor ?? 0),
    cupRewardUsed: order.cupRewardUsed ?? false,
    cupRewardDiscount: minorUnitsToMoneyString(order.cupRewardDiscountMinor ?? 0),
    cupRewardProductId: order.cupRewardProductId ?? null,
    cupRewardProductNameEn: order.cupRewardProductNameEn ?? null,
    cupRewardProductNameAr: order.cupRewardProductNameAr ?? null,
    cupRewardOrderItemId: order.cupRewardOrderItemId ?? null,
    pickupAt: order.pickupAt.toISOString(),
    branchTimezone: order.branchTimezone,
    branchCode: order.branchCode,
    branchNameEn: order.branchNameEn,
    branchNameAr: order.branchNameAr,
    customerNote: order.customerNote,
    paidAt: order.paidAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: items.map(toOrderItemPublic),
    statusEvents: statusEvents.map(toOrderStatusEventPublic),
  };
}

export function toCustomerOrderPublic(order: OrderDetailRow, now: Date): OrderCustomerPublic {
  const base = toOrderPublic(order);
  const cancellationRequest = toCancellationRequestPublic(order.cancellationRequest);
  return {
    ...base,
    cancellationRequest,
    canCancelDirectly: canCustomerDirectCancel(order, now, order.cancellationRequest),
    canRequestCancellation: canCustomerRequestCancellation(order, now, order.cancellationRequest),
  };
}

export function toAdminOrderPublic(
  order: OrderDetailRow,
  now: Date,
  extras?: { loyaltyPointsEarned?: number | null },
): OrderAdminPublic {
  const base = toOrderPublic(order);
  return {
    ...base,
    cancellationRequest: toCancellationRequestAdminPublic(order.cancellationRequest),
    canAccept: canStaffAcceptOrder(order, now),
    canDecline: canStaffDeclineOrder(order, now),
    canApproveCancellation: canStaffReviewCancellationPending(order, order.cancellationRequest),
    canRejectCancellation: canStaffReviewCancellationPending(order, order.cancellationRequest),
    canStartPreparing: canStartPreparing(order),
    canMarkReady: canMarkReady(order),
    canComplete: canCompleteFulfillment(order),
    loyaltyPointsEarned: extras?.loyaltyPointsEarned ?? undefined,
  };
}

export type OrderSummaryPublic = Omit<OrderPublic, 'items' | 'statusEvents'> & {
  itemCount: number;
  /** Always empty on list endpoints; satisfies OpenAPI / client deserializers */
  items: [];
  statusEvents: [];
};

export function toOrderSummaryPublic(order: Order & { items: OrderItem[] }): OrderSummaryPublic {
  const full = toOrderPublic({ ...order, statusEvents: [], cancellationRequest: null });
  const { items: _items, statusEvents: _events, ...summary } = full;
  return {
    ...summary,
    itemCount: order.items.length,
    items: [],
    statusEvents: [],
  };
}
