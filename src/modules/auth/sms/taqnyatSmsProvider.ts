import type {
  SendOtpParams,
  SendOtpResult,
  SmsFailureReason,
  SmsProvider,
} from './SmsProvider';
import { buildOtpMessage } from './otpMessageTemplates';
import type { TaqnyatOtpTemplates } from './smsConfig';
import { SmsProviderUnavailableError } from './SmsProvider';

export const TAQNYAT_MESSAGES_URL = 'https://api.taqnyat.sa/v1/messages';

/** Kept below the mobile app's 30 second receive timeout. */
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_PROVIDER_MESSAGE_LENGTH = 200;

export interface TaqnyatSmsProviderOptions {
  token: string;
  sender: string;
  /** When set, sends the registered template by name instead of the message text. */
  templates?: TaqnyatOtpTemplates;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Documented error codes: https://dev.taqnyat.sa/en/doc/sms/ */
const REASON_BY_CODE: Record<number, SmsFailureReason> = {
  2: 'INSUFFICIENT_BALANCE',
  3: 'INSUFFICIENT_BALANCE',
  13: 'SENDER_NOT_AUTHORIZED',
  14: 'SENDER_NOT_AUTHORIZED',
  15: 'RECIPIENT_REJECTED',
  16: 'SENDER_NOT_AUTHORIZED',
  24: 'SENDER_NOT_AUTHORIZED',
  101: 'ACCESS_RESTRICTED',
  102: 'ACCESS_RESTRICTED',
  103: 'COUNTRY_NOT_ENABLED',
  104: 'ACCESS_RESTRICTED',
  130: 'TEMPLATE_REJECTED',
  131: 'TEMPLATE_REJECTED',
  132: 'TEMPLATE_REJECTED',
  133: 'TEMPLATE_REJECTED',
  134: 'TEMPLATE_REJECTED',
  135: 'TEMPLATE_REJECTED',
  136: 'TEMPLATE_REJECTED',
  137: 'TEMPLATE_REJECTED',
  138: 'TEMPLATE_REJECTED',
  139: 'TEMPLATE_REJECTED',
};

/** Fallback for responses that only carry a message, as in the published schema. */
const REASON_BY_MESSAGE: Array<[RegExp, SmsFailureReason]> = [
  [/template|variable/i, 'TEMPLATE_REJECTED'],
  [/balance/i, 'INSUFFICIENT_BALANCE'],
  [/sender/i, 'SENDER_NOT_AUTHORIZED'],
  [/country/i, 'COUNTRY_NOT_ENABLED'],
  [/mobile|recipient/i, 'RECIPIENT_REJECTED'],
  [/\bip\b|proxy|disabled/i, 'ACCESS_RESTRICTED'],
  [/credential|token/i, 'INVALID_TOKEN'],
];

type TaqnyatResponseBody = Record<string, unknown>;

function readProviderCode(body: TaqnyatResponseBody): number | undefined {
  for (const value of [body.errorCode, body.code]) {
    const code = Number(value);
    if (value !== null && value !== '' && Number.isInteger(code)) {
      return code;
    }
  }
  return undefined;
}

function classifyFailure(
  httpStatus: number,
  providerCode: number | undefined,
  message: string,
): SmsFailureReason {
  if (httpStatus === 401) {
    return 'INVALID_TOKEN';
  }
  const byCode = providerCode === undefined ? undefined : REASON_BY_CODE[providerCode];
  if (byCode) {
    return byCode;
  }
  const byMessage = REASON_BY_MESSAGE.find(([pattern]) => pattern.test(message));
  if (byMessage) {
    return byMessage[1];
  }
  return httpStatus === 403 ? 'ACCESS_RESTRICTED' : 'PROVIDER_ERROR';
}

/** True when `rejected` lists a number; Taqnyat documents it as a string such as "[]". */
function hasRejectedRecipient(rejected: unknown): boolean {
  return rejected !== undefined && /\d/.test(JSON.stringify(rejected) ?? '');
}

/** Sends the backend-generated OTP through Taqnyat. Never retries, to avoid duplicate SMS. */
export class TaqnyatSmsProvider implements SmsProvider {
  constructor(private readonly options: TaqnyatSmsProviderOptions) {}

  async sendOtp(params: SendOtpParams): Promise<SendOtpResult> {
    const { status, body } = await this.post(params);
    const rawMessage = typeof body.message === 'string' ? body.message : '';
    const bodyStatus = Number(body.statusCode ?? status);
    const succeeded = status >= 200 && status < 300 && bodyStatus >= 200 && bodyStatus < 300;

    if (!succeeded) {
      const failureStatus = status >= 400 ? status : bodyStatus;
      const providerCode = readProviderCode(body);
      throw new SmsProviderUnavailableError('Taqnyat rejected the SMS request', {
        reason: classifyFailure(failureStatus, providerCode, rawMessage),
        httpStatus: failureStatus,
        providerCode,
        providerMessage: this.sanitize(rawMessage, params.otpCode),
      });
    }

    if (hasRejectedRecipient(body.rejected) || body.totalCount === 0) {
      throw new SmsProviderUnavailableError('Taqnyat rejected the recipient', {
        reason: 'RECIPIENT_REJECTED',
        httpStatus: status,
      });
    }

    const messageId = body.messageId;
    if ((typeof messageId !== 'string' && typeof messageId !== 'number') || messageId === '') {
      throw new SmsProviderUnavailableError('Taqnyat returned an unexpected response', {
        reason: 'PROVIDER_ERROR',
        httpStatus: status,
      });
    }
    return { providerMessageId: String(messageId) };
  }

  private async post(
    params: SendOtpParams,
  ): Promise<{ status: number; body: TaqnyatResponseBody }> {
    const { token, sender, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = this.options;
    try {
      const response = await fetchImpl(TAQNYAT_MESSAGES_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          recipients: [params.phoneE164.replace(/\D/g, '')],
          sender,
          ...this.messageContent(params),
        }),
        // Do not forward the bearer token to a redirected host.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      return { status: response.status, body: parseBody(await response.text()) };
    } catch (error) {
      // The original error is dropped on purpose: it may reference request data.
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new SmsProviderUnavailableError(
        timedOut ? 'Taqnyat request timed out' : 'Taqnyat request failed',
        { reason: timedOut ? 'TIMEOUT' : 'NETWORK_ERROR' },
      );
    }
  }

  /** Registered template by name, or the same approved wording as plain text. */
  private messageContent({ otpCode, locale }: SendOtpParams): Record<string, unknown> {
    const { templates } = this.options;
    return templates
      ? { templateName: templates.names[locale], variables: { [templates.variable]: otpCode } }
      : { body: buildOtpMessage(otpCode, locale) };
  }

  /** Remove the token, the OTP, and any long digit run before a message can be logged. */
  private sanitize(message: string, otpCode: string): string | undefined {
    const cleaned = message
      .split(this.options.token)
      .join('[redacted]')
      .split(otpCode)
      .join('[redacted]')
      .replace(/\d{5,}/g, '[redacted]')
      .trim();
    return cleaned ? cleaned.slice(0, MAX_PROVIDER_MESSAGE_LENGTH) : undefined;
  }
}

function parseBody(text: string): TaqnyatResponseBody {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? (parsed as TaqnyatResponseBody) : {};
  } catch {
    return {};
  }
}
