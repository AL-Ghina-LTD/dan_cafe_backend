import type { OrganizationUserStatus } from '@prisma/client-organization';

export type StaffBranchSummary = {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
};

/** API-facing staff status (INACTIVE maps to DB DISABLED). */
export type StaffApiStatus = 'ACTIVE' | 'INACTIVE';

export type StaffPublic = {
  id: string;
  fullName: string;
  email: string;
  status: StaffApiStatus;
  roles: string[];
  branches: StaffBranchSummary[];
  createdAt: string;
  updatedAt: string;
};

export function toStaffApiStatus(status: OrganizationUserStatus): StaffApiStatus {
  if (status === 'ACTIVE') {
    return 'ACTIVE';
  }
  return 'INACTIVE';
}

export function staffApiStatusToDb(status: StaffApiStatus): OrganizationUserStatus {
  return status === 'ACTIVE' ? 'ACTIVE' : 'DISABLED';
}

export function dbStatusMatchesApiFilter(
  dbStatus: OrganizationUserStatus,
  filter: StaffApiStatus,
): boolean {
  if (filter === 'ACTIVE') {
    return dbStatus === 'ACTIVE';
  }
  return dbStatus !== 'ACTIVE';
}
