import type { SendOtpParams, SendOtpResult, SmsProvider } from './SmsProvider';
import { SmsProviderUnavailableError } from './SmsProvider';

/**
 * Production placeholder until a real third-party provider is wired.
 * Never pretends an SMS was sent.
 */
export class ProductionSmsProviderGate implements SmsProvider {
  async sendOtp(_params: SendOtpParams): Promise<SendOtpResult> {
    const provider = process.env.SMS_PROVIDER?.trim().toLowerCase();
    if (!provider || provider === 'none') {
      throw new SmsProviderUnavailableError();
    }
    throw new SmsProviderUnavailableError(
      `SMS provider "${provider}" is not implemented yet`,
    );
  }
}
