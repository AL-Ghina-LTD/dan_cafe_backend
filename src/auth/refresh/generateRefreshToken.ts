import { createHash, createHmac, randomBytes } from 'node:crypto';

export function hashRefreshToken(rawToken: string): string {
  const pepper = process.env.REFRESH_TOKEN_PEPPER?.trim();
  if (pepper && pepper.length > 0) {
    return createHmac('sha256', pepper).update(rawToken, 'utf8').digest('hex');
  }
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateRefreshTokenPair(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = randomBytes(32).toString('base64url');
  return {
    rawToken,
    tokenHash: hashRefreshToken(rawToken),
  };
}
