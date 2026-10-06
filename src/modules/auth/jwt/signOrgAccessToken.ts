import jwt from 'jsonwebtoken';

import {
  getOrgJwtAccessTtlSeconds,
  getOrgJwtAudience,
  getOrgJwtIssuer,
  getOrgJwtSecret,
} from './orgJwt.config';

export interface SignOrgAccessTokenInput {
  userId: string;
  organizationId: string;
  organizationSlug: string;
  roles: string[];
}

export function signOrgAccessToken(input: SignOrgAccessTokenInput): {
  accessToken: string;
  accessTokenExpiresIn: number;
} {
  const expiresIn = getOrgJwtAccessTtlSeconds();
  const accessToken = jwt.sign(
    {
      organizationId: input.organizationId,
      organizationSlug: input.organizationSlug,
      roles: input.roles,
    },
    getOrgJwtSecret(),
    {
      subject: input.userId,
      issuer: getOrgJwtIssuer(),
      audience: getOrgJwtAudience(),
      expiresIn,
    },
  );

  return { accessToken, accessTokenExpiresIn: expiresIn };
}
