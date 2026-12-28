import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { OtpLocale } from '../otp/otpLocale';
import { SmsProviderUnavailableError, type SmsFailureReason } from './SmsProvider';
import { buildOtpMessage } from './otpMessageTemplates';
import type { TaqnyatOtpTemplates } from './smsConfig';
import { TAQNYAT_MESSAGES_URL, TaqnyatSmsProvider } from './taqnyatSmsProvider';

const TOKEN = 'fake-taqnyat-token';
const OTP = '482915';

const SUCCESS_BODY = {
  statusCode: 201,
  messageId: 5452899970,
  cost: 0.026,
  currency: 'SAR',
  totalCount: 1,
  msgLength: 2,
  accepted: '[966501234567,]',
  rejected: '[]',
};

type FetchCall = { url: string; init: RequestInit };

function createProvider(
  respond: (call: FetchCall) => Promise<Response>,
  timeoutMs?: number,
  templates?: TaqnyatOtpTemplates,
) {
  const calls: FetchCall[] = [];
  const provider = new TaqnyatSmsProvider({
    token: TOKEN,
    sender: 'DAN CAFE-AD',
    timeoutMs,
    templates,
    fetchImpl: async (url, init) => {
      const call = { url: String(url), init: init ?? {} };
      calls.push(call);
      return respond(call);
    },
  });
  return { provider, calls };
}

function json(status: number, body: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

function send(
  provider: TaqnyatSmsProvider,
  phoneE164 = '+966501234567',
  locale: OtpLocale = 'ar',
) {
  return provider.sendOtp({ phoneE164, otpCode: OTP, organizationSlug: 'dan-cafe', locale });
}

async function captureFailure(
  provider: TaqnyatSmsProvider,
): Promise<SmsProviderUnavailableError> {
  try {
    await send(provider);
  } catch (error) {
    assert.ok(error instanceof SmsProviderUnavailableError);
    return error;
  }
  return assert.fail('expected sendOtp to fail');
}

describe('TaqnyatSmsProvider', () => {
  it('sends the documented request structure', async () => {
    const { provider, calls } = createProvider(() => json(201, SUCCESS_BODY));
    const result = await send(provider);

    assert.deepEqual(result, { providerMessageId: '5452899970' });
    assert.equal(calls.length, 1);
    const { url, init } = calls[0]!;
    assert.equal(url, 'https://api.taqnyat.sa/v1/messages');
    assert.equal(url, TAQNYAT_MESSAGES_URL);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    const headers = new Headers(init.headers);
    assert.equal(headers.get('authorization'), `Bearer ${TOKEN}`);
    assert.match(headers.get('content-type') ?? '', /^application\/json/);
    assert.deepEqual(JSON.parse(String(init.body)), {
      recipients: ['966501234567'],
      body: `رمز التحقق الخاص بك في دان كافيه هو: ${OTP}\n\nلا تشارك هذا الرمز مع أي شخص.`,
      sender: 'DAN CAFE-AD',
    });
  });

  it('sends registered templates by name, without message text', async () => {
    const templates = { names: { ar: 'TEST_AR', en: 'TEST_EN' }, variable: 'code' };
    for (const [locale, templateName] of [['ar', 'TEST_AR'], ['en', 'TEST_EN']] as const) {
      const { provider, calls } = createProvider(() => json(201, SUCCESS_BODY), undefined, templates);
      await send(provider, undefined, locale);
      assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), {
        recipients: ['966501234567'],
        sender: 'DAN CAFE-AD',
        templateName,
        variables: { code: OTP },
      });
    }
  });

  it('formats a Pakistan recipient without the plus sign', async () => {
    const { provider, calls } = createProvider(() => json(201, SUCCESS_BODY));
    await send(provider, '+923001234567');
    assert.deepEqual(JSON.parse(String(calls[0]!.init.body)).recipients, ['923001234567']);
  });

  const failures: Array<[string, number, unknown, SmsFailureReason]> = [
    ['invalid token', 401, { statusCode: 401, message: 'invalid credentials information' }, 'INVALID_TOKEN'],
    ['zero balance (code)', 400, { statusCode: 400, message: 'x', errorCode: 2 }, 'INSUFFICIENT_BALANCE'],
    ['low balance (message only)', 400, { statusCode: 400, message: 'Your balance is not enough' }, 'INSUFFICIENT_BALANCE'],
    ['unaccepted sender (code)', 400, { statusCode: 400, message: 'x', code: 13 }, 'SENDER_NOT_AUTHORIZED'],
    ['inactive sender (message only)', 400, { statusCode: 400, message: 'Sender Name not active' }, 'SENDER_NOT_AUTHORIZED'],
    ['invalid recipient', 400, { statusCode: 400, message: 'Mobile(s) number(s) is not specified or incorrect' }, 'RECIPIENT_REJECTED'],
    ['country not enabled', 400, { statusCode: 400, message: 'this country Not authorized to using the API', errorCode: 103 }, 'COUNTRY_NOT_ENABLED'],
    ['inactive template (code)', 400, { statusCode: 400, message: 'x', errorCode: 131 }, 'TEMPLATE_REJECTED'],
    ['template variable (message only)', 400, { statusCode: 400, message: 'Missing variable: code' }, 'TEMPLATE_REJECTED'],
    ['IP not authorized', 400, { statusCode: 400, message: 'this ip Not authorized to using the API' }, 'ACCESS_RESTRICTED'],
    ['forbidden', 403, {}, 'ACCESS_RESTRICTED'],
    ['server error', 500, {}, 'PROVIDER_ERROR'],
    ['error status inside HTTP 200', 200, { statusCode: 401, message: 'invalid credentials information' }, 'INVALID_TOKEN'],
    ['recipient listed as rejected', 201, { ...SUCCESS_BODY, accepted: '[]', rejected: '[923001234567,]' }, 'RECIPIENT_REJECTED'],
    ['no accepted recipient', 201, { ...SUCCESS_BODY, totalCount: 0, accepted: '[]' }, 'RECIPIENT_REJECTED'],
    ['missing message id', 201, { statusCode: 201 }, 'PROVIDER_ERROR'],
  ];
  for (const [name, status, body, reason] of failures) {
    it(`maps ${name} to ${reason} without retrying`, async () => {
      const { provider, calls } = createProvider(() => json(status, body));
      const error = await captureFailure(provider);
      assert.equal(error.details.reason, reason);
      assert.equal(calls.length, 1);
    });
  }

  it('handles a non-JSON response', async () => {
    const { provider } = createProvider(async () => new Response('<html>', { status: 502 }));
    assert.equal((await captureFailure(provider)).details.reason, 'PROVIDER_ERROR');
  });

  it('reports network failures without leaking the original error', async () => {
    const { provider, calls } = createProvider(async () => {
      throw new TypeError(`fetch failed ${TOKEN} ${OTP}`);
    });
    const error = await captureFailure(provider);
    assert.equal(error.details.reason, 'NETWORK_ERROR');
    assert.equal(calls.length, 1);
    assert.ok(!`${error.stack}${JSON.stringify(error)}`.includes(TOKEN));
    assert.equal(error.cause, undefined);
  });

  it('times out without retrying', async () => {
    const { provider, calls } = createProvider(
      ({ init }) =>
        new Promise((_resolve, reject) => {
          // Keep the event loop alive: AbortSignal.timeout uses an unref'd timer.
          const keepAlive = setTimeout(() => reject(new Error('no abort')), 5_000);
          init.signal!.addEventListener('abort', () => {
            clearTimeout(keepAlive);
            reject(init.signal!.reason);
          });
        }),
      20,
    );
    assert.equal((await captureFailure(provider)).details.reason, 'TIMEOUT');
    assert.equal(calls.length, 1);
  });

  it('removes the token, OTP, and phone from provider messages', async () => {
    const { provider } = createProvider(() =>
      json(400, { statusCode: 400, message: `bad ${TOKEN} ${OTP} 966501234567` }),
    );
    const { providerMessage } = (await captureFailure(provider)).details;
    assert.equal(providerMessage, 'bad [redacted] [redacted] [redacted]');
  });

  it('uses the exact client-approved wording', () => {
    assert.equal(
      buildOtpMessage(OTP, 'ar'),
      'رمز التحقق الخاص بك في دان كافيه هو: 482915\n\nلا تشارك هذا الرمز مع أي شخص.',
    );
    assert.equal(
      buildOtpMessage(OTP, 'en'),
      'Your Dan Cafe verification code is: 482915\n\nDo not share this code with anyone.',
    );
  });
});
