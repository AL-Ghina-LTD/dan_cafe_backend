import type { Prisma } from '@prisma/client-organization';

/**
 * Serializes OTP requests and Developer OTP changes per phone. Prevents duplicate SMS and stops
 * a number from becoming a developer entry while a customer is signing up with it.
 */
export async function lockPhone(tx: Prisma.TransactionClient, phoneE164: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`otp:${phoneE164}`}, 0))`;
}
