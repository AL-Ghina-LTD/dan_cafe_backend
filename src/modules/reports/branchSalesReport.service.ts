import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';
import { OrderStatus, PaymentStatus } from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../middleware/authorization/loadStaffAuthorization';
import { minorUnitsToMoneyString } from '../orders/money';
import { resolveBranchSalesScope } from './reportAccess';

export type BranchSalesReportInput = {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchId?: string;
  from: Date;
  to: Date;
};

export type BranchSalesReportPublic = {
  branchId: string | null;
  from: string;
  to: string;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  grossSales: string;
  discounts: string;
  netSales: string;
  currencyCode: string;
};

function branchWhereFromScope(scope: {
  branchId?: string;
  branchIds?: string[];
}): { branchId?: string | { in: string[] } } {
  if (scope.branchId) {
    return { branchId: scope.branchId };
  }
  if (scope.branchIds) {
    return { branchId: { in: scope.branchIds } };
  }
  return {};
}

/**
 * Recognized sales: COMPLETED + PAID orders by pickup completion time (pickupQrConsumedAt).
 * Gross = sum(subtotal); discounts = loyalty + cup reward; net = sum(total paid).
 * Cancelled count uses cancelledAt in range; unpaid/refunded orders excluded from sales.
 */
export async function getBranchSalesReport(
  input: BranchSalesReportInput,
): Promise<BranchSalesReportPublic> {
  const scope = resolveBranchSalesScope(input.staff, input.branchId);
  const branchWhere = branchWhereFromScope(scope);

  const completedWhere = {
    ...branchWhere,
    status: OrderStatus.COMPLETED,
    paymentStatus: PaymentStatus.PAID,
    pickupQrConsumedAt: {
      gte: input.from,
      lte: input.to,
    },
  };

  const cancelledWhere = {
    ...branchWhere,
    status: OrderStatus.CANCELLED,
    cancelledAt: {
      gte: input.from,
      lte: input.to,
    },
  };

  const [completedAgg, cancelledCount, sampleCurrency] = await Promise.all([
    input.organizationPrisma.order.aggregate({
      where: completedWhere,
      _count: { _all: true },
      _sum: {
        subtotalAmountMinor: true,
        loyaltyDiscountMinor: true,
        cupRewardDiscountMinor: true,
        totalAmountMinor: true,
      },
    }),
    input.organizationPrisma.order.count({ where: cancelledWhere }),
    input.organizationPrisma.order.findFirst({
      where: completedWhere,
      select: { currencyCode: true },
    }),
  ]);

  const grossMinor = completedAgg._sum.subtotalAmountMinor ?? 0;
  const loyaltyMinor = completedAgg._sum.loyaltyDiscountMinor ?? 0;
  const cupMinor = completedAgg._sum.cupRewardDiscountMinor ?? 0;
  const discountMinor = loyaltyMinor + cupMinor;
  const netMinor = completedAgg._sum.totalAmountMinor ?? 0;

  return {
    branchId: scope.branchId ?? null,
    from: input.from.toISOString(),
    to: input.to.toISOString(),
    completedOrdersCount: completedAgg._count._all,
    cancelledOrdersCount: cancelledCount,
    grossSales: minorUnitsToMoneyString(grossMinor),
    discounts: minorUnitsToMoneyString(discountMinor),
    netSales: minorUnitsToMoneyString(netMinor),
    currencyCode: sampleCurrency?.currencyCode ?? 'SAR',
  };
}
