import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertBranchAccess } from '../../../middleware/authorization/branchAccess';
import { OrderError } from '../errors';

export function assertStaffCanAccessOrderBranch(
  staff: StaffAuthorizationContext,
  branchId: string,
): void {
  try {
    assertBranchAccess(staff.roles, staff.assignedBranchIds, branchId);
  } catch {
    throw new OrderError('ORDER_FORBIDDEN', 403, 'You do not have access to this order');
  }
}

export function branchScopeWhere(staff: StaffAuthorizationContext): { branchId?: { in: string[] } } {
  if (staff.isOrganizationAdmin) {
    return {};
  }
  return { branchId: { in: staff.assignedBranchIds } };
}
