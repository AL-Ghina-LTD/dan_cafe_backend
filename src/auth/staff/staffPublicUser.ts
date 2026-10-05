import type { OrganizationUser } from '@prisma/client-organization';

export type StaffPublicUser = {
  id: string;
  email: string;
  fullName: string | null;
  status: string;
};

export function toStaffPublicUser(user: OrganizationUser): StaffPublicUser {
  return {
    id: user.id,
    email: user.email ?? '',
    fullName: user.fullName,
    status: user.status,
  };
}
