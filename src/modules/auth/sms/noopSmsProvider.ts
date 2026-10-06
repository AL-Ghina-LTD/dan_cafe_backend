import type { SendOtpParams, SendOtpResult, SmsProvider } from './SmsProvider';

/** Development / tests: does not send external SMS. */
export class NoopSmsProvider implements SmsProvider {
  async sendOtp(_params: SendOtpParams): Promise<SendOtpResult> {
    return {};
  }
}
