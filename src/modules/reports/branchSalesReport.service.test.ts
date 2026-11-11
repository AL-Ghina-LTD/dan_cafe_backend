import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { AuthError } from '../auth/errors';
import { getBranchSalesReport } from './branchSalesReport.service';

const BRANCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_BRANCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function adminStaff() {
  return {
    userId: 'admin',
    roles: ['ADMIN'],
    assignedBranchIds: [],
    isOrganizationAdmin: true,
  };
}

function managerStaff(branchIds: string[]) {
  return {
    userId: 'mgr',
    roles: ['MANAGER'],
    assignedBranchIds: branchIds,
    isOrganizationAdmin: false,
  };
}

function employeeStaff() {
  return {
    userId: 'emp',
    roles: ['EMPLOYEE'],
    assignedBranchIds: [BRANCH_ID],
    isOrganizationAdmin: false,
  };
}

describe('getBranchSalesReport', () => {
  const from = new Date('2026-11-01T00:00:00.000Z');
  const to = new Date('2026-11-30T23:59:59.999Z');

  it('ADMIN aggregates sales for a branch', async () => {
    const prisma = {
      order: {
        aggregate: async () => ({
          _count: { _all: 2 },
          _sum: {
            subtotalAmountMinor: 50000,
            loyaltyDiscountMinor: 1000,
            cupRewardDiscountMinor: 500,
            totalAmountMinor: 48500,
          },
        }),
        count: async () => 1,
        findFirst: async () => ({ currencyCode: 'SAR' }),
      },
    } as unknown as OrganizationPrismaClient;

    const report = await getBranchSalesReport({
      organizationPrisma: prisma,
      staff: adminStaff(),
      branchId: BRANCH_ID,
      from,
      to,
    });
    assert.equal(report.completedOrdersCount, 2);
    assert.equal(report.cancelledOrdersCount, 1);
    assert.equal(report.grossSales, '500.00');
    assert.equal(report.discounts, '15.00');
    assert.equal(report.netSales, '485.00');
  });

  it('MANAGER denied for unassigned branch filter', async () => {
    const prisma = {} as OrganizationPrismaClient;
    await assert.rejects(
      () =>
        getBranchSalesReport({
          organizationPrisma: prisma,
          staff: managerStaff([BRANCH_ID]),
          branchId: OTHER_BRANCH,
          from,
          to,
        }),
      (e: unknown) => e instanceof AuthError,
    );
  });

  it('EMPLOYEE forbidden', async () => {
    const prisma = {} as OrganizationPrismaClient;
    await assert.rejects(
      () =>
        getBranchSalesReport({
          organizationPrisma: prisma,
          staff: employeeStaff(),
          branchId: BRANCH_ID,
          from,
          to,
        }),
      (e: unknown) => e instanceof AuthError && e.code === 'AUTH_FORBIDDEN',
    );
  });
});
