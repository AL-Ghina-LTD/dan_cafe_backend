/**
 * Server-side safeguard on top of the ERP switch, in every environment including production.
 * Anything other than an explicit `true` keeps the feature off.
 */
export function isDeveloperOtpAvailable(): boolean {
  return process.env.DEVELOPER_OTP_ENABLED?.trim().toLowerCase() === 'true';
}

/** Wrong codes in a row, across all challenges, before an entry switches itself off. */
export const DEVELOPER_OTP_MAX_FAILED_ATTEMPTS = 10;
