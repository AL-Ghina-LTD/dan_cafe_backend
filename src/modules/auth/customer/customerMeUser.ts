import type { OrganizationUser } from '@prisma/client-organization';

import type { CustomerPublicUser } from './publicUser';
import { toCustomerPublicUser } from './publicUser';

export interface CustomerMeUser extends CustomerPublicUser {
  phoneVerifiedAt: string | null;
}

export function toCustomerMeUser(user: OrganizationUser): CustomerMeUser {
  const base = toCustomerPublicUser(user);
  return {
    ...base,
    phoneVerifiedAt: user.phoneVerifiedAt?.toISOString() ?? null,
  };
}
