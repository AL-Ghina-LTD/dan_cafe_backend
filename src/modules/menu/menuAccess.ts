import { AuthError } from '../auth/errors';
import { ORGANIZATION_ROLE_KEYS } from '../auth/roles/organizationRoleKeys';
import type { StaffAuthorizationContext } from '../../middleware/authorization/loadStaffAuthorization';

/** ADMIN or MANAGER may read master menu; EMPLOYEE denied. */
export function assertCanReadMasterMenu(staff: StaffAuthorizationContext): void {
  const allowed =
    staff.isOrganizationAdmin ||
    staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER);
  if (!allowed) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Master menu read access is required');
  }
}

/** Only organization ADMIN may modify master menu. */
export function assertCanWriteMasterMenu(staff: StaffAuthorizationContext): void {
  if (!staff.isOrganizationAdmin) {
    throw new AuthError('AUTH_FORBIDDEN', 403, 'Organization administrator access is required');
  }
}
