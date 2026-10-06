import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertBranchAccess } from '../../../middleware/authorization/branchAccess';
import { ORGANIZATION_ROLE_KEYS } from '../../auth/roles/organizationRoleKeys';
import { AuthError } from '../../auth/errors';
import { BranchError } from '../errors';

/** ADMIN or MANAGER may list branches; EMPLOYEE is denied. */
export function assertCanListAdminBranches(staff: StaffAuthorizationContext): void {
  const isManager = staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER);
  if (!staff.isOrganizationAdmin && !isManager) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Branch management access is required');
  }
}

/** ADMIN or assigned MANAGER may update a branch; EMPLOYEE denied. */
export function assertCanUpdateBranch(
  staff: StaffAuthorizationContext,
  branchId: string,
): void {
  if (staff.isOrganizationAdmin) {
    return;
  }
  const isManager = staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER);
  if (!isManager) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Branch management access is required');
  }
  try {
    assertBranchAccess(staff.roles, staff.assignedBranchIds, branchId);
  } catch (error) {
    if (error instanceof AuthError && error.code === 'AUTH_BRANCH_ACCESS_DENIED') {
      throw new BranchError('BRANCH_FORBIDDEN', 403, 'You do not have access to this branch');
    }
    throw error;
  }
}
