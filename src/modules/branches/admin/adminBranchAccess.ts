import type { StaffAuthorizationContext } from '../../../middleware/authorization/loadStaffAuthorization';
import { ORGANIZATION_ROLE_KEYS } from '../../auth/roles/organizationRoleKeys';
import { AuthError } from '../../auth/errors';

/** ADMIN, MANAGER, or EMPLOYEE may list branches scoped in listAdminBranches. */
export function assertCanListAdminBranches(staff: StaffAuthorizationContext): void {
  if (staff.isOrganizationAdmin) {
    return;
  }
  const isManager = staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER);
  const isEmployee = staff.roles.includes(ORGANIZATION_ROLE_KEYS.EMPLOYEE);
  if (!isManager && !isEmployee) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Branch management access is required');
  }
}

/** Only organization ADMIN may update branch records. */
export function assertCanUpdateBranch(staff: StaffAuthorizationContext, branchId: string): void {
  if (!staff.isOrganizationAdmin) {
    throw new AuthError(
      'AUTH_FORBIDDEN',
      403,
      'Organization administrator access is required',
    );
  }
  void branchId;
}
