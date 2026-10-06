import { AuthError } from '../../modules/auth/errors';
import {
  hasOrganizationAdminRole,
  ORGANIZATION_ROLE_KEYS,
} from '../../modules/auth/roles/organizationRoleKeys';

/**
 * ADMIN: organization-wide branch access.
 * MANAGER / EMPLOYEE: only assigned branch IDs.
 * CUSTOMER (and others): no staff branch management access.
 */
export function userCanAccessBranch(
  roles: string[],
  assignedBranchIds: readonly string[],
  branchId: string,
): boolean {
  if (hasOrganizationAdminRole(roles)) {
    return true;
  }
  const isBranchStaff =
    roles.includes(ORGANIZATION_ROLE_KEYS.EMPLOYEE) ||
    roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER);
  if (!isBranchStaff) {
    return false;
  }
  return assignedBranchIds.includes(branchId);
}

export function assertBranchAccess(
  roles: string[],
  assignedBranchIds: readonly string[],
  branchId: string,
): void {
  if (!userCanAccessBranch(roles, assignedBranchIds, branchId)) {
    throw new AuthError(
      'AUTH_BRANCH_ACCESS_DENIED',
      403,
      'You do not have access to this branch',
    );
  }
}
