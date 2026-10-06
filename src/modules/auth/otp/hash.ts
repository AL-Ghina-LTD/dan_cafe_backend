import { createHmac, timingSafeEqual } from 'node:crypto';

import { getOtpPepper } from './config';

export function hashOtpCode(otp: string): string {
  const pepper = getOtpPepper();
  return createHmac('sha256', pepper).update(otp, 'utf8').digest('hex');
}

export function verifyOtpCode(otp: string, codeHash: string): boolean {
  const computed = hashOtpCode(otp);
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(codeHash, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
