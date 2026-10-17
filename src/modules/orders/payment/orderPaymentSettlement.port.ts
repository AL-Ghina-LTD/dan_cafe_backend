import type { BranchAcceptanceStatus, PaymentStatus } from '@prisma/client-organization';

/** Result applied to a new order at create time (replaceable when gateway ships). */
export type OrderCreatePaymentSettlement = {
  paymentStatus: PaymentStatus;
  paidAt: Date;
  branchAcceptanceStatus: BranchAcceptanceStatus;
  branchResponseDeadlineAt: Date;
};

export interface OrderPaymentSettlementPort {
  settlementForNewOrder(now: Date): OrderCreatePaymentSettlement;
}

/** TEMPORARY DEVELOPMENT BEHAVIOR — auto-PAID until real payment provider exists. */
export class DevelopmentAutoPaidSettlement implements OrderPaymentSettlementPort {
  private readonly branchResponseWindowMs = 10 * 60 * 1000;

  settlementForNewOrder(now: Date): OrderCreatePaymentSettlement {
    return {
      paymentStatus: 'PAID',
      paidAt: now,
      branchAcceptanceStatus: 'AWAITING_RESPONSE',
      branchResponseDeadlineAt: new Date(now.getTime() + this.branchResponseWindowMs),
    };
  }
}

export const defaultOrderPaymentSettlement: OrderPaymentSettlementPort =
  new DevelopmentAutoPaidSettlement();
