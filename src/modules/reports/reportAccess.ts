import type { StaffAuthorizationContext } from '../../middleware/authorization/loadStaffAuthorization';
import { assertBranchAccess } from '../../middleware/authorization/branchAccess';
import { ORGANIZATION_ROLE_KEYS } from '../auth/roles/organizationRoleKeys';
import { AuthError } from '../auth/errors';

/** ADMIN or MANAGER may read branch sales reports; EMPLOYEE denied. */
export function assertCanViewBranchSalesReport(staff: StaffAuthorizationContext): void {
  if (staff.isOrganizationAdmin) {
    return;
  }
  if (staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER)) {
    return;
  }
  throw new AuthError('AUTH_FORBIDDEN', 403, 'Branch sales report access is required');
}

export function resolveBranchSalesScope(
  staff: StaffAuthorizationContext,
  branchId?: string,
): { branchId?: string; branchIds?: string[] } {
  assertCanViewBranchSalesReport(staff);

  if (branchId) {
    assertBranchAccess(staff.roles, staff.assignedBranchIds, branchId);
    return { branchId };
  }

  if (staff.isOrganizationAdmin) {
    return {};
  }

  return { branchIds: [...staff.assignedBranchIds] };
}
