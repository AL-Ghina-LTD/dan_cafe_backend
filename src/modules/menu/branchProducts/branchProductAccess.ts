import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertBranchAccess } from '../../../middleware/authorization/branchAccess';
import { ORGANIZATION_ROLE_KEYS } from '../../auth/roles/organizationRoleKeys';
import { AuthError } from '../../auth/errors';
import { BranchError } from '../../branches/errors';

/** ADMIN or assigned MANAGER may manage branch product offerings; EMPLOYEE denied. */
export function assertCanManageBranchProducts(
  staff: StaffAuthorizationContext,
  branchId: string,
): void {
  if (staff.isOrganizationAdmin) {
    return;
  }
  const isManager = staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER);
  if (!isManager) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Branch product management access is required');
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
