import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { assertBranchAccess } from '../../../middleware/authorization/branchAccess';
import { ORGANIZATION_ROLE_KEYS } from '../../auth/roles/organizationRoleKeys';
import { AuthError } from '../../auth/errors';
import { BranchError } from '../../branches/errors';
import { MenuError } from '../errors';

/** MANAGER may only toggle isAvailable on products already offered at the branch. */
export function assertManagerBranchProductAvailabilityChange(input: {
  staff: StaffAuthorizationContext;
  payload: { isOffered: boolean; isAvailable: boolean };
  hasExistingOffering: boolean;
}): void {
  if (input.staff.isOrganizationAdmin) {
    return;
  }
  if (!input.staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER)) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Branch product management access is required');
  }
  if (!input.hasExistingOffering) {
    throw new MenuError(
      'BRANCH_PRODUCT_FORBIDDEN',
      403,
      'Only administrators can add or remove branch product offerings',
    );
  }
  if (!input.payload.isOffered) {
    throw new MenuError(
      'BRANCH_PRODUCT_FORBIDDEN',
      403,
      'Only administrators can add or remove branch product offerings',
    );
  }
}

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
