import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { hashOtpCode } from '../otp/hash';
import { NoopSmsProvider } from '../sms/noopSmsProvider';
import { ProductionSmsProviderGate } from '../sms/productionSmsProviderGate';
import { requestCustomerOtp } from './requestOtp.service';

const PEPPER = 'test-pepper-min-16-chars!!';

type OtpChallengeMock = {
  findFirst: (args: unknown) => Promise<{ createdAt: Date } | null>;
  count: (args: unknown) => Promise<number>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
};

function createMockPrisma(overrides?: Partial<OtpChallengeMock>): OrganizationPrismaClient {
  const store: {
    createCalls: Array<{ data: Record<string, unknown> }>;
    updateManyCalls: unknown[];
  } = { createCalls: [], updateManyCalls: [] };

  const otpChallenge: OtpChallengeMock = {
    findFirst: async () => null,
    count: async () => 0,
    updateMany: async (args) => {
      store.updateManyCalls.push(args);
      return { count: 1 };
    },
    create: async (args) => {
      const typed = args as { data: Record<string, unknown> };
      store.createCalls.push(typed);
      return { id: 'challenge-uuid-1' };
    },
    update: async () => ({}),
    ...overrides,
  };

  const client = {
    otpChallenge,
    _store: store,
  } as unknown as OrganizationPrismaClient & { _store: typeof store };

  return client;
}

describe('requestCustomerOtp', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env = { ...envBackup };
    process.env.OTP_PEPPER = PEPPER;
    process.env.NODE_ENV = 'test';
    process.env.OTP_DEV_MODE = 'true';
    delete process.env.SMS_PROVIDER;
  });

  afterEach(() => {
    process.env = envBackup;
  });

  it('creates OTP row with hash only and returns devOtp when dev gate is on', async () => {
    const prisma = createMockPrisma();
    const client = prisma as OrganizationPrismaClient & {
      _store: { createCalls: Array<{ data: Record<string, unknown> }> };
    };

    const result = await requestCustomerOtp({
      organizationPrisma: prisma,
      organizationSlug: 'dan-cafe',
      phoneRaw: '+966501234567',
      ipAddress: '203.0.113.10',
      userAgent: 'test-agent',
      smsProvider: new NoopSmsProvider(),
      now: new Date('2026-10-05T00:00:00.000Z'),
    });

    assert.equal(result.challengeId, 'challenge-uuid-1');
    assert.equal(result.expiresIn, 300);
    assert.equal(result.retryAfter, 60);
    assert.ok(result.devOtp);
    assert.match(result.devOtp!, /^\d{6}$/);

    const created = client._store.createCalls[0]?.data;
    assert.ok(created);
    assert.equal(created.phoneE164, '+966501234567');
    const hash = created.codeHash as string;
    assert.ok(hash);
    assert.notEqual(hash, result.devOtp);
    assert.equal(hash, hashOtpCode(result.devOtp!));
    assert.equal(created.purpose, 'LOGIN');
    assert.equal(created.maxAttempts, 5);
  });

  it('does not return devOtp when NODE_ENV is production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.OTP_DEV_MODE = 'true';

    const prisma = createMockPrisma();

    await assert.rejects(
      () =>
        requestCustomerOtp({
          organizationPrisma: prisma,
          organizationSlug: 'dan-cafe',
          phoneRaw: '+966501234567',
          ipAddress: '203.0.113.10',
          userAgent: null,
          smsProvider: new ProductionSmsProviderGate(),
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_SMS_UNAVAILABLE');
        assert.equal(error.statusCode, 503);
        return true;
      },
    );
  });

  it('returns devOtp only when OTP_DEV_MODE is true (non-production)', async () => {
    process.env.NODE_ENV = 'development';
    process.env.OTP_DEV_MODE = 'false';

    const prisma = createMockPrisma();

    await assert.rejects(
      () =>
        requestCustomerOtp({
          organizationPrisma: prisma,
          organizationSlug: 'dan-cafe',
          phoneRaw: '+966501234567',
          ipAddress: '203.0.113.1',
          userAgent: null,
          smsProvider: new ProductionSmsProviderGate(),
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_SMS_UNAVAILABLE');
        return true;
      },
    );
  });

  it('rejects invalid phone numbers', async () => {
    const prisma = createMockPrisma();

    await assert.rejects(
      () =>
        requestCustomerOtp({
          organizationPrisma: prisma,
          organizationSlug: 'dan-cafe',
          phoneRaw: 'not-a-phone',
          ipAddress: null,
          userAgent: null,
          smsProvider: new NoopSmsProvider(),
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_INVALID_PHONE');
        return true;
      },
    );
  });

  it('enforces resend cooldown per phone', async () => {
    const now = new Date('2026-10-05T12:00:00.000Z');
    const prisma = createMockPrisma({
      findFirst: async () => ({ createdAt: new Date(now.getTime() - 30_000) }),
    });

    await assert.rejects(
      () =>
        requestCustomerOtp({
          organizationPrisma: prisma,
          organizationSlug: 'dan-cafe',
          phoneRaw: '+966501234567',
          ipAddress: '198.51.100.1',
          userAgent: null,
          smsProvider: new NoopSmsProvider(),
          now,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_RESEND_TOO_SOON');
        assert.equal(error.statusCode, 429);
        assert.ok(error.retryAfter && error.retryAfter > 0);
        return true;
      },
    );
  });

  it('enforces hourly phone limit', async () => {
    const prisma = createMockPrisma({
      count: async (args) => {
        const typed = args as { where?: { ipAddress?: string } };
        if (typed.where?.ipAddress) {
          return 0;
        }
        return 5;
      },
    });

    await assert.rejects(
      () =>
        requestCustomerOtp({
          organizationPrisma: prisma,
          organizationSlug: 'dan-cafe',
          phoneRaw: '+966501234567',
          ipAddress: '198.51.100.2',
          userAgent: null,
          smsProvider: new NoopSmsProvider(),
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_RATE_LIMITED');
        return true;
      },
    );
  });

  it('enforces hourly IP limit', async () => {
    const prisma = createMockPrisma({
      count: async (args) => {
        const typed = args as { where?: { ipAddress?: string } };
        if (typed.where?.ipAddress) {
          return 20;
        }
        return 0;
      },
    });

    await assert.rejects(
      () =>
        requestCustomerOtp({
          organizationPrisma: prisma,
          organizationSlug: 'dan-cafe',
          phoneRaw: '+966501234567',
          ipAddress: '198.51.100.3',
          userAgent: null,
          smsProvider: new NoopSmsProvider(),
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_OTP_RATE_LIMITED');
        return true;
      },
    );
  });

  it('supersedes previous active LOGIN challenges for the same phone', async () => {
    const prisma = createMockPrisma();
    const client = prisma as OrganizationPrismaClient & {
      _store: { updateManyCalls: unknown[] };
    };
    const now = new Date('2026-10-05T12:00:00.000Z');

    await requestCustomerOtp({
      organizationPrisma: prisma,
      organizationSlug: 'dan-cafe',
      phoneRaw: '+966501234567',
      ipAddress: '198.51.100.4',
      userAgent: null,
      smsProvider: new NoopSmsProvider(),
      now,
    });

    assert.equal(client._store.updateManyCalls.length, 1);
    const updateMany = client._store.updateManyCalls[0] as {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    };
    assert.equal(updateMany.where.purpose, 'LOGIN');
    assert.equal(updateMany.where.consumedAt, null);
    assert.ok(updateMany.data.consumedAt);
  });

  it('uses the provided organization Prisma client (tenant-scoped)', async () => {
    let createInvoked = false;
    const base = createMockPrisma();
    const wrapped = {
      otpChallenge: {
        ...(base as unknown as { otpChallenge: OtpChallengeMock }).otpChallenge,
        create: async (args: unknown) => {
          createInvoked = true;
          return { id: 'id-2' };
        },
      },
    } as unknown as OrganizationPrismaClient;

    await requestCustomerOtp({
      organizationPrisma: wrapped,
      organizationSlug: 'dan-cafe',
      phoneRaw: '+966501234567',
      ipAddress: '198.51.100.5',
      userAgent: null,
      smsProvider: new NoopSmsProvider(),
    });

    assert.equal(createInvoked, true);
  });

  it('fails safely in production when SMS provider is unavailable', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.OTP_DEV_MODE;
    delete process.env.SMS_PROVIDER;

    let createCalled = false;
    const base = createMockPrisma();
    const wrapped = {
      otpChallenge: {
        ...(base as unknown as { otpChallenge: OtpChallengeMock }).otpChallenge,
        create: async () => {
          createCalled = true;
          return { id: 'x' };
        },
      },
    } as unknown as OrganizationPrismaClient;

    await assert.rejects(
      () =>
        requestCustomerOtp({
          organizationPrisma: wrapped,
          organizationSlug: 'dan-cafe',
          phoneRaw: '+966501234567',
          ipAddress: '198.51.100.6',
          userAgent: null,
        }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.equal(error.code, 'AUTH_SMS_UNAVAILABLE');
        return true;
      },
    );

    assert.equal(createCalled, false);
  });
});
