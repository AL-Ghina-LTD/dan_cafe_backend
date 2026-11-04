import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { assertCustomerSessionUser } from '../../auth/session/assertCustomerSessionUser';
import { toOrderSummaryPublic, type OrderSummaryPublic } from '../orderDto';
import {
  buildListPagination,
  normalizeListLimit,
  normalizeListPage,
  type ListPaginationMeta,
} from '../listPagination';
import {
  customerOrderListFilterWhere,
  normalizeCustomerOrderListFilter,
  type CustomerOrderListFilter,
} from './customerOrderListFilter';

export type ListCustomerOrdersInput = {
  organizationPrisma: OrganizationPrismaClient;
  customerUserId: string;
  page?: number;
  limit?: number;
  filter?: unknown;
  now?: Date;
};

export type ListCustomerOrdersResult = {
  orders: OrderSummaryPublic[];
  pagination: ListPaginationMeta;
};

export async function listCustomerOrders(
  input: ListCustomerOrdersInput,
): Promise<ListCustomerOrdersResult> {
  const now = input.now ?? new Date();
  const page = normalizeListPage(input.page);
  const limit = normalizeListLimit(input.limit, 50, 20);
  const filter: CustomerOrderListFilter = normalizeCustomerOrderListFilter(input.filter);
  const skip = (page - 1) * limit;

  await input.organizationPrisma.$transaction(async (tx) => {
    await assertCustomerSessionUser(tx, input.customerUserId, now);
  });

  const where = {
    customerUserId: input.customerUserId,
    ...customerOrderListFilterWhere(filter),
  };

  const [total, rows] = await Promise.all([
    input.organizationPrisma.order.count({ where }),
    input.organizationPrisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: { items: true },
    }),
  ]);

  return {
    orders: rows.map(toOrderSummaryPublic),
    pagination: buildListPagination(page, limit, total),
  };
}
