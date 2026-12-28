import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';

import express from 'express';

import { TAQNYAT_TOKEN_ENV } from '../../../modules/auth/sms/smsConfig';
import { TAQNYAT_MESSAGES_URL } from '../../../modules/auth/sms/taqnyatSmsProvider';
import { validateRequest } from '../../../middleware/validation/validate.middleware';
import { customerOtpRequestBodySchema } from '../../../schema/auth/customerAuth.schema';
import { postCustomerOtpRequest } from './requestOtp.controller';

const AR = /^رمز التحقق الخاص بك في دان كافيه هو: \d{6}\n\nلا تشارك هذا الرمز مع أي شخص\.$/;
const EN = /^Your Dan Cafe verification code is: \d{6}\n\nDo not share this code with anyone\.$/;

/** Real HTTP route with a fake database and a fake Taqnyat, so no SMS can be sent. */
describe('POST /customer/otp/request language', () => {
  const envBackup = { ...process.env };
  const realFetch = globalThis.fetch;
  const sent: Array<Record<string, unknown>> = [];
  let server: ReturnType<express.Express['listen']>;
  let url: string;

  before(async () => {
    const models = {
      $executeRaw: async () => 1,
      developerOtpEntry: { findUnique: async () => null },
      otpChallenge: {
        findFirst: async () => null,
        count: async () => 0,
        updateMany: async () => ({ count: 0 }),
        create: async () => ({ id: 'challenge-1' }),
        update: async () => ({}),
      },
    };
    const organizationPrisma = {
      ...models,
      $transaction: async (fn: (tx: typeof models) => unknown) => fn(models),
    };
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      Object.assign(req, { tenant: { organizationPrisma, organizationSlug: 'dan-cafe' } });
      next();
    });
    app.post('/otp', validateRequest('auth', { body: customerOtpRequestBodySchema }), postCustomerOtpRequest);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/otp`;

    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), TAQNYAT_MESSAGES_URL);
      sent.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ statusCode: 201, messageId: 1 }), { status: 201 });
    };
  });

  after(async () => {
    globalThis.fetch = realFetch;
    process.env = envBackup;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    sent.length = 0;
    process.env = { ...envBackup, NODE_ENV: 'test', OTP_PEPPER: 'test-pepper-min-16-chars!!' };
    process.env.SMS_PROVIDER = 'taqnyat';
    process.env[TAQNYAT_TOKEN_ENV] = 'fake-token';
    delete process.env.TAQNYAT_USE_TEMPLATES;
    delete process.env.OTP_ALLOWED_COUNTRIES;
  });

  async function requestOtp(language?: string) {
    // `fetch` adds its own Accept-Language, so use node:http to control the header.
    const { request } = await import('node:http');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (language !== undefined) headers['Accept-Language'] = language;
    return new Promise<{ status: number; body: any }>((resolve, reject) => {
      const req = request(url, { method: 'POST', headers }, (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(text) }));
      });
      req.on('error', reject);
      req.end(JSON.stringify({ phone: '+966501234567' }));
    });
  }

  const cases: Array<[string | undefined, RegExp]> = [
    ['ar', AR],
    ['ar-SA', AR],
    ['en', EN],
    ['en-US,en;q=0.9', EN],
    ['EN', EN],
    [undefined, AR],
    ['', AR],
    ['fr', AR],
    ['*', AR],
    ['en;q=0', AR],
    ['{"text":"hacked"}', AR],
  ];
  for (const [language, expected] of cases) {
    it(`Accept-Language ${JSON.stringify(language)} sends ${expected === AR ? 'Arabic' : 'English'}`, async () => {
      const { status, body } = await requestOtp(language);
      assert.equal(status, 200);
      assert.deepEqual(body.data, { challengeId: 'challenge-1', expiresIn: 300, retryAfter: 60 });
      assert.equal(sent.length, 1);
      assert.match(String(sent[0]!.body), expected);
    });
  }

  it('selects the registered template by language when enabled', async () => {
    process.env.TAQNYAT_USE_TEMPLATES = 'true';
    process.env.TAQNYAT_OTP_TEMPLATE_AR = 'DAN_CAFE_OTP_AR';
    process.env.TAQNYAT_OTP_TEMPLATE_EN = 'DAN_CAFE_OTP_EN';
    process.env.TAQNYAT_OTP_TEMPLATE_VARIABLE = 'code';
    await requestOtp('en');
    await requestOtp();
    assert.deepEqual(sent.map((message) => message.templateName), ['DAN_CAFE_OTP_EN', 'DAN_CAFE_OTP_AR']);
    for (const message of sent) {
      assert.match((message.variables as { code: string }).code, /^\d{6}$/);
      assert.equal('body' in message, false);
    }
  });

  it('returns 503 and sends nothing when template settings are incomplete', async () => {
    process.env.TAQNYAT_USE_TEMPLATES = 'true';
    delete process.env.TAQNYAT_OTP_TEMPLATE_VARIABLE;
    const { status, body } = await requestOtp('en');
    assert.equal(status, 503);
    assert.equal(body.error, 'AUTH_SMS_UNAVAILABLE');
    assert.equal(sent.length, 0);
  });
});
