import { AuthConfigurationError } from '../otp/config';

const DEFAULT_ACCESS_TTL_SECONDS = 900;
const DEFAULT_ISSUER = 'dan-cafe-org';
const DEFAULT_AUDIENCE = 'dan-cafe-customer-api';

export function getOrgJwtSecret(): string {
  const secret = process.env.ORG_JWT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new AuthConfigurationError(
      'ORG_JWT_SECRET must be set (min 16 characters) for organization access tokens',
    );
  }
  return secret;
}

export function getOrgJwtIssuer(): string {
  return process.env.ORG_JWT_ISSUER?.trim() || DEFAULT_ISSUER;
}

export function getOrgJwtAudience(): string {
  return process.env.ORG_JWT_AUDIENCE?.trim() || DEFAULT_AUDIENCE;
}

export function getOrgJwtAccessTtlSeconds(): number {
  const raw = process.env.ORG_JWT_ACCESS_TTL_SECONDS;
  if (!raw) {
    return DEFAULT_ACCESS_TTL_SECONDS;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_ACCESS_TTL_SECONDS;
}
