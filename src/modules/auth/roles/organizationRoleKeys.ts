export const ORGANIZATION_ROLE_KEYS = {
  CUSTOMER: 'CUSTOMER',
  EMPLOYEE: 'EMPLOYEE',
  MANAGER: 'MANAGER',
  ADMIN: 'ADMIN',
} as const;

export type OrganizationRoleKey =
  (typeof ORGANIZATION_ROLE_KEYS)[keyof typeof ORGANIZATION_ROLE_KEYS];

export const STAFF_ROLE_KEYS: readonly OrganizationRoleKey[] = [
  ORGANIZATION_ROLE_KEYS.EMPLOYEE,
  ORGANIZATION_ROLE_KEYS.MANAGER,
  ORGANIZATION_ROLE_KEYS.ADMIN,
];

export function hasStaffRole(roles: string[]): boolean {
  return STAFF_ROLE_KEYS.some((key) => roles.includes(key));
}

export function hasOrganizationAdminRole(roles: string[]): boolean {
  return roles.includes(ORGANIZATION_ROLE_KEYS.ADMIN);
}
