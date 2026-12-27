import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import type { PrismaClient as OrganizationPrismaClient } from '@prisma/client-organization';

import { AuthError } from '../errors';
import { hashOtpCode } from '../otp/hash';
import { NoopSmsProvider } from '../sms/noopSmsProvider';
import { ProductionSmsProviderGate } from '../sms/productionSmsProviderGate';
import { SmsProviderUnavailableError, type SendOtpParams } from '../sms/SmsProvider';
import { TAQNYAT_TOKEN_ENV } from '../sms/smsConfig';
import { requestCustomerOtp } from './requestOtp.service';

const PEPPER = 'test-pepper-min-16-chars!!';

type OtpChallengeMock = {
  findFirst: (args: unknown) => Promise<{ createdAt: Date } | null>;
  count: (args: unknown) => Promise<number>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
};

/** Interactive transactions run against the same mock client. */
function withTransaction<T extends object>(models: T) {
  const tx = { ...models, $executeRaw: async () => 1 };
  return { ...tx, $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx) };
}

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
    ...withTransaction({ otpChallenge }),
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
    delete process.env.OTP_ALLOWED_COUNTRIES;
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
    const wrapped = withTransaction({
      otpChallenge: {
        ...(base as unknown as { otpChallenge: OtpChallengeMock }).otpChallenge,
        create: async (args: unknown) => {
          createInvoked = true;
          return { id: 'id-2' };
        },
      },
    }) as unknown as OrganizationPrismaClient;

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

  describe('with Taqnyat selected', () => {
    const baseInput = {
      organizationSlug: 'dan-cafe',
      phoneRaw: '923001234567',
      ipAddress: '198.51.100.7',
      userAgent: null,
    };

    beforeEach(() => {
      process.env.NODE_ENV = 'development';
      process.env.OTP_DEV_MODE = 'true';
      process.env.SMS_PROVIDER = 'taqnyat';
      process.env[TAQNYAT_TOKEN_ENV] = 'fake-token';
      process.env.OTP_ALLOWED_COUNTRIES = 'SA,PK';
    });

    it('sends the stored code once and never returns devOtp', async (t) => {
      const logs = t.mock.method(console, 'log', () => undefined);
      const updates: unknown[] = [];
      const prisma = createMockPrisma({ update: async (args) => updates.push(args) });
      const sent: SendOtpParams[] = [];

      const result = await requestCustomerOtp({
        ...baseInput,
        organizationPrisma: prisma,
        smsProvider: {
          sendOtp: async (params) => {
            sent.push(params);
            return { providerMessageId: '5452899970' };
          },
        },
      });

      assert.deepEqual(result, {
        challengeId: 'challenge-uuid-1',
        expiresIn: 300,
        retryAfter: 60,
      });
      assert.equal(sent.length, 1);
      assert.equal(sent[0]!.phoneE164, '+923001234567');
      assert.match(sent[0]!.otpCode, /^\d{6}$/);
      const created = (
        prisma as unknown as { _store: { createCalls: Array<{ data: { codeHash: string } }> } }
      )._store.createCalls;
      assert.equal(created[0]!.data.codeHash, hashOtpCode(sent[0]!.otpCode));
      assert.deepEqual(updates, [
        { where: { id: 'challenge-uuid-1' }, data: { providerMessageId: '5452899970' } },
      ]);
      const logged = JSON.stringify(logs.mock.calls.map((call) => call.arguments));
      assert.ok(!logged.includes(sent[0]!.otpCode));
      assert.ok(!logged.includes('923001234567'));
    });

    it('returns 503, invalidates the code, and logs the reason when delivery fails', async (t) => {
      const errors = t.mock.method(console, 'error', () => undefined);
      const updates: Array<{ data: { consumedAt?: Date } }> = [];
      let otpCode = '';

      await assert.rejects(
        () =>
          requestCustomerOtp({
            ...baseInput,
            organizationPrisma: createMockPrisma({
              update: async (args) => updates.push(args as (typeof updates)[number]),
            }),
            smsProvider: {
              sendOtp: async (params) => {
                otpCode = params.otpCode;
                throw new SmsProviderUnavailableError('failed', {
                  reason: 'INSUFFICIENT_BALANCE',
                  httpStatus: 400,
                });
              },
            },
          }),
        (error: unknown) => {
          assert.ok(error instanceof AuthError);
          assert.equal(error.code, 'AUTH_SMS_UNAVAILABLE');
          assert.equal(error.statusCode, 503);
          return true;
        },
      );

      assert.equal(updates.length, 1);
      assert.ok(updates[0]!.data.consumedAt);
      const logged = JSON.stringify(errors.mock.calls.map((call) => call.arguments));
      assert.match(logged, /INSUFFICIENT_BALANCE/);
      assert.ok(!logged.includes(otpCode));
    });

    it('keeps the code valid when saving the message id fails', async (t) => {
      t.mock.method(console, 'log', () => undefined);
      t.mock.method(console, 'error', () => undefined);
      let updateCalls = 0;
      const result = await requestCustomerOtp({
        ...baseInput,
        organizationPrisma: createMockPrisma({
          update: async () => {
            updateCalls += 1;
            throw new Error('db down');
          },
        }),
        smsProvider: { sendOtp: async () => ({ providerMessageId: '1' }) },
      });
      assert.equal(result.challengeId, 'challenge-uuid-1');
      assert.equal(updateCalls, 1);
    });

    it('does not send when the phone is inside the resend cooldown', async () => {
      let sends = 0;
      const now = new Date();
      await assert.rejects(
        () =>
          requestCustomerOtp({
            ...baseInput,
            now,
            organizationPrisma: createMockPrisma({ findFirst: async () => ({ createdAt: now }) }),
            smsProvider: {
              sendOtp: async () => {
                sends += 1;
                return {};
              },
            },
          }),
        (error: unknown) => error instanceof AuthError && error.code === 'AUTH_OTP_RESEND_TOO_SOON',
      );
      assert.equal(sends, 0);
    });

    it('returns 503 before creating a challenge when the token is missing', async (t) => {
      t.mock.method(console, 'error', () => undefined);
      delete process.env[TAQNYAT_TOKEN_ENV];
      const prisma = createMockPrisma();
      await assert.rejects(
        () => requestCustomerOtp({ ...baseInput, organizationPrisma: prisma }),
        (error: unknown) => error instanceof AuthError && error.code === 'AUTH_SMS_UNAVAILABLE',
      );
      const store = (prisma as unknown as { _store: { createCalls: unknown[] } })._store;
      assert.equal(store.createCalls.length, 0);
    });

    it('rejects a country outside OTP_ALLOWED_COUNTRIES as an invalid phone', async () => {
      process.env.OTP_ALLOWED_COUNTRIES = 'SA';
      await assert.rejects(
        () => requestCustomerOtp({ ...baseInput, organizationPrisma: createMockPrisma() }),
        (error: unknown) => error instanceof AuthError && error.code === 'AUTH_INVALID_PHONE',
      );
    });
  });
});
