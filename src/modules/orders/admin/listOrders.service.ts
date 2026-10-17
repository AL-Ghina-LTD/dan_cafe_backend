import type {
  OrderStatus,
  PaymentStatus,
  PrismaClient as OrganizationPrismaClient,
} from '@prisma/client-organization';

import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertStaffCanAccessOrderBranch, branchScopeWhere } from './orderAccess';
import { toOrderSummaryPublic, type OrderSummaryPublic } from '../orderDto';
import { normalizeListLimit, normalizeListPage } from '../listPagination';

export type ListAdminOrdersInput = {
  organizationPrisma: OrganizationPrismaClient;
  staff: StaffAuthorizationContext;
  branchId?: string;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  orderNumber?: string;
  page?: number;
  limit?: number;
};

export type ListAdminOrdersResult = {
  orders: OrderSummaryPublic[];
  page: number;
  limit: number;
  total: number;
};

export async function listAdminOrders(input: ListAdminOrdersInput): Promise<ListAdminOrdersResult> {
  const page = normalizeListPage(input.page);
  const limit = normalizeListLimit(input.limit, 50, 20);
  const skip = (page - 1) * limit;

  if (input.branchId) {
    assertStaffCanAccessOrderBranch(input.staff, input.branchId);
  }

  const scope = input.branchId ? {} : branchScopeWhere(input.staff);
  const where = {
    ...scope,
    ...(input.branchId ? { branchId: input.branchId } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.paymentStatus ? { paymentStatus: input.paymentStatus } : {}),
    ...(input.orderNumber
      ? { orderNumber: { contains: input.orderNumber.trim(), mode: 'insensitive' as const } }
      : {}),
  };

  const [total, rows] = await Promise.all([
    input.organizationPrisma.order.count({ where }),
    input.organizationPrisma.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { items: true },
    }),
  ]);

  return {
    orders: rows.map(toOrderSummaryPublic),
    page,
    limit,
    total,
  };
}
