import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { requireOrganizationAdminRoles } from '../../middleware/authorization/loadStaffAuthorization';
import { AuthError } from '../auth/errors';
import { BusinessConfigError } from './errors';
import {
  getBusinessSetting,
  getBusinessSettingsForErp,
  updateBusinessSettingsBatch,
} from './businessConfig.service';
import { BUSINESS_CONFIG_KEYS } from './registry';

type MockState = {
  settings: Map<string, { valueJson: unknown; updatedByUserId: string | null }>;
  audits: Array<Record<string, unknown>>;
  failAuditOnNext?: boolean;
};

function buildMockPrisma(initial?: MockState) {
  const state: MockState = initial ?? {
    settings: new Map(),
    audits: [],
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client: any = {
    businessSetting: {
      findUnique: async ({ where }: { where: { key: string } }) => {
        const row = state.settings.get(where.key);
        if (!row) return null;
        return {
          key: where.key,
          valueJson: row.valueJson,
          updatedByUserId: row.updatedByUserId,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      },
      findMany: async ({ where }: { where?: { key?: { in: string[] } } }) => {
        const keys = where?.key?.in;
        const entries = [...state.settings.entries()];
        const filtered = keys ? entries.filter(([k]) => keys.includes(k)) : entries;
        return filtered.map(([key, row]) => ({
          key,
          valueJson: row.valueJson,
          updatedByUserId: row.updatedByUserId,
          createdAt: new Date(),
          updatedAt: new Date(),
        }));
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { key: string };
        create: { valueJson: unknown; updatedByUserId: string };
        update: { valueJson: unknown; updatedByUserId: string };
      }) => {
        const next = state.settings.has(where.key) ? update : create;
        state.settings.set(where.key, {
          valueJson: next.valueJson,
          updatedByUserId: next.updatedByUserId,
        });
        return { key: where.key, ...next };
      },
    },
    businessConfigurationAudit: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (state.failAuditOnNext) {
          state.failAuditOnNext = false;
          throw new Error('audit insert failed');
        }
        state.audits.push(data);
        return data;
      },
      count: async () => state.audits.length,
      findMany: async () => [],
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const settingsSnapshot = new Map(state.settings);
      const auditsLen = state.audits.length;
      try {
        return await fn(client as OrganizationPrismaClient);
      } catch (error) {
        state.settings = settingsSnapshot;
        state.audits.length = auditsLen;
        throw error;
      }
    },
    __state: state,
  };

  return client as unknown as OrganizationPrismaClient & { __state: MockState };
}

describe('businessConfig service', () => {
  it('default loyalty.enabled resolves false without DB row', async () => {
    const prisma = buildMockPrisma();
    const value = await getBusinessSetting(prisma, BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED);
    assert.equal(value, false);
  });

  it('default spend amount resolves 1000', async () => {
    const prisma = buildMockPrisma();
    const value = await getBusinessSetting(
      prisma,
      BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR,
    );
    assert.equal(value, 1000);
  });

  it('default points/block resolves 1', async () => {
    const prisma = buildMockPrisma();
    const value = await getBusinessSetting(
      prisma,
      BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK,
    );
    assert.equal(value, 1);
  });

  it('ADMIN GET snapshot includes loyalty category', async () => {
    const prisma = buildMockPrisma();
    const snapshot = await getBusinessSettingsForErp(prisma);
    assert.equal(snapshot.categories.length, 2);
    assert.equal(snapshot.categories[0]?.key, 'cups');
    assert.equal(snapshot.categories[0]?.settings.length, 3);
    assert.equal(snapshot.categories[1]?.key, 'loyalty');
    assert.equal(snapshot.categories[1]?.settings.length, 6);
  });

  it('valid update persists and returns snapshot', async () => {
    const prisma = buildMockPrisma();
    const result = await updateBusinessSettingsBatch({
      organizationPrisma: prisma,
      updatedByUserId: 'admin-1',
      settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: true }],
    });
    const enabled = result.categories
      .flatMap((c) => c.settings)
      .find((s) => s.key === BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED);
    assert.equal(enabled?.value, true);
    assert.equal(
      (prisma as unknown as { __state: MockState }).__state.settings.get(
        BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED,
      )?.valueJson,
      true,
    );
  });

  it('unknown key rejected', async () => {
    const prisma = buildMockPrisma();
    await assert.rejects(
      () =>
        updateBusinessSettingsBatch({
          organizationPrisma: prisma,
          updatedByUserId: 'admin-1',
          settings: [{ key: 'unknown.key', value: 123 }],
        }),
      (e: unknown) =>
        e instanceof BusinessConfigError && e.code === 'BUSINESS_CONFIG_UNKNOWN_KEY',
    );
  });

  it('wrong boolean type rejected', async () => {
    const prisma = buildMockPrisma();
    await assert.rejects(
      () =>
        updateBusinessSettingsBatch({
          organizationPrisma: prisma,
          updatedByUserId: 'admin-1',
          settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: 'yes' }],
        }),
      (e: unknown) =>
        e instanceof BusinessConfigError && e.code === 'BUSINESS_CONFIG_INVALID_VALUE',
    );
  });

  it('spend amount 0 rejected', async () => {
    const prisma = buildMockPrisma();
    await assert.rejects(
      () =>
        updateBusinessSettingsBatch({
          organizationPrisma: prisma,
          updatedByUserId: 'admin-1',
          settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR, value: 0 }],
        }),
      (e: unknown) =>
        e instanceof BusinessConfigError && e.code === 'BUSINESS_CONFIG_INVALID_VALUE',
    );
  });

  it('negative points rejected', async () => {
    const prisma = buildMockPrisma();
    await assert.rejects(
      () =>
        updateBusinessSettingsBatch({
          organizationPrisma: prisma,
          updatedByUserId: 'admin-1',
          settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK, value: -1 }],
        }),
      (e: unknown) =>
        e instanceof BusinessConfigError && e.code === 'BUSINESS_CONFIG_INVALID_VALUE',
    );
  });

  it('audit row created on change', async () => {
    const prisma = buildMockPrisma();
    await updateBusinessSettingsBatch({
      organizationPrisma: prisma,
      updatedByUserId: 'admin-1',
      settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: true }],
    });
    const audits = (prisma as unknown as { __state: MockState }).__state.audits;
    assert.equal(audits.length, 1);
    assert.equal(audits[0]?.configKey, BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED);
  });

  it('unchanged value does not create duplicate audit', async () => {
    const prisma = buildMockPrisma();
    await updateBusinessSettingsBatch({
      organizationPrisma: prisma,
      updatedByUserId: 'admin-1',
      settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: true }],
    });
    await updateBusinessSettingsBatch({
      organizationPrisma: prisma,
      updatedByUserId: 'admin-1',
      settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: true }],
    });
    const audits = (prisma as unknown as { __state: MockState }).__state.audits;
    assert.equal(audits.length, 1);
  });

  it('update + audit atomic � audit failure rolls back setting write', async () => {
    const prisma = buildMockPrisma();
    (prisma as unknown as { __state: MockState }).__state.failAuditOnNext = true;
    await assert.rejects(
      () =>
        updateBusinessSettingsBatch({
          organizationPrisma: prisma,
          updatedByUserId: 'admin-1',
          settings: [{ key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: true }],
        }),
      () => true,
    );
    assert.equal((prisma as unknown as { __state: MockState }).__state.settings.size, 0);
  });

  it('multiple-setting update works', async () => {
    const prisma = buildMockPrisma();
    await updateBusinessSettingsBatch({
      organizationPrisma: prisma,
      updatedByUserId: 'admin-1',
      settings: [
        { key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: true },
        { key: BUSINESS_CONFIG_KEYS.LOYALTY_POINTS_PER_SPEND_BLOCK, value: 2 },
      ],
    });
    const state = (prisma as unknown as { __state: MockState }).__state;
    assert.equal(state.settings.size, 2);
    assert.equal(state.audits.length, 2);
  });

  it('invalid setting in batch prevents whole batch (pre-transaction)', async () => {
    const prisma = buildMockPrisma();
    await assert.rejects(
      () =>
        updateBusinessSettingsBatch({
          organizationPrisma: prisma,
          updatedByUserId: 'admin-1',
          settings: [
            { key: BUSINESS_CONFIG_KEYS.LOYALTY_ENABLED, value: true },
            { key: BUSINESS_CONFIG_KEYS.LOYALTY_SPEND_AMOUNT_MINOR, value: 0 },
          ],
        }),
      (e: unknown) =>
        e instanceof BusinessConfigError && e.code === 'BUSINESS_CONFIG_INVALID_VALUE',
    );
    assert.equal((prisma as unknown as { __state: MockState }).__state.settings.size, 0);
  });

  it('MANAGER forbidden at admin gate', () => {
    assert.throws(
      () => requireOrganizationAdminRoles(['MANAGER']),
      (e: unknown) => e instanceof AuthError && e.code === 'AUTH_FORBIDDEN',
    );
  });

  it('EMPLOYEE forbidden at admin gate', () => {
    assert.throws(
      () => requireOrganizationAdminRoles(['EMPLOYEE']),
      (e: unknown) => e instanceof AuthError && e.code === 'AUTH_FORBIDDEN',
    );
  });
});
