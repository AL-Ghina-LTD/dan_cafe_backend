import type { OrganizationUser } from '@prisma/client-organization';

export type StaffMeUser = {
  id: string;
  email: string;
  fullName: string | null;
  status: string;
};

export function toStaffMeUser(user: OrganizationUser): StaffMeUser {
  return {
    id: user.id,
    email: user.email ?? '',
    fullName: user.fullName,
    status: user.status,
  };
}
