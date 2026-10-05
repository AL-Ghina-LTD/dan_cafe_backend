import type { OrganizationUser } from '@prisma/client-organization';

export interface CustomerPublicUser {
  id: string;
  phoneE164: string | null;
  fullName: string | null;
  email: string | null;
  status: OrganizationUser['status'];
}

export function toCustomerPublicUser(user: OrganizationUser): CustomerPublicUser {
  return {
    id: user.id,
    phoneE164: user.phoneE164,
    fullName: user.fullName,
    email: user.email,
    status: user.status,
  };
}
