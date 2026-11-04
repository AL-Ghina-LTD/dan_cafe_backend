import {
  BranchAcceptanceStatus,
  OrderStatus,
  type Prisma,
} from '@prisma/client-organization';

export type CustomerOrderListFilter = 'all' | 'active' | 'past';

export function normalizeCustomerOrderListFilter(raw: unknown): CustomerOrderListFilter {
  if (typeof raw !== 'string') {
    return 'all';
  }
  const value = raw.trim().toLowerCase();
  if (value === 'active' || value === 'past') {
    return value;
  }
  return 'all';
}

const PAST_ORDER_STATUSES: OrderStatus[] = [OrderStatus.COMPLETED, OrderStatus.CANCELLED];

const PAST_BRANCH_INTAKE_STATUSES: BranchAcceptanceStatus[] = [
  BranchAcceptanceStatus.DECLINED,
  BranchAcceptanceStatus.TIMED_OUT,
];

/** Terminal orders for My Orders “Past” tab (matches lifecycle, not invented statuses). */
export function customerOrderListPastWhere(): Prisma.OrderWhereInput {
  return {
    OR: [
      { status: { in: PAST_ORDER_STATUSES } },
      { branchAcceptanceStatus: { in: PAST_BRANCH_INTAKE_STATUSES } },
    ],
  };
}

/** In-progress orders for My Orders “Active” tab (includes scheduled pickup still open). */
export function customerOrderListActiveWhere(): Prisma.OrderWhereInput {
  return {
    AND: [
      { status: { notIn: PAST_ORDER_STATUSES } },
      { branchAcceptanceStatus: { notIn: PAST_BRANCH_INTAKE_STATUSES } },
    ],
  };
}

export function customerOrderListFilterWhere(
  filter: CustomerOrderListFilter,
): Prisma.OrderWhereInput {
  switch (filter) {
    case 'active':
      return customerOrderListActiveWhere();
    case 'past':
      return customerOrderListPastWhere();
    default:
      return {};
  }
}
