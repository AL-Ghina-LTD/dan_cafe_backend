import type { StaffAuthorizationContext } from '../../middleware/authorization/loadStaffAuthorization';
import { assertBranchAccess } from '../../middleware/authorization/branchAccess';
import { ORGANIZATION_ROLE_KEYS } from '../auth/roles/organizationRoleKeys';
import { StockError } from './errors';

export function assertStaffCanReadBranchStock(
  staff: StaffAuthorizationContext,
  branchId: string,
): void {
  try {
    assertBranchAccess(staff.roles, staff.assignedBranchIds, branchId);
  } catch {
    throw new StockError('STOCK_FORBIDDEN', 403, 'You do not have access to this branch stock');
  }
}

export function assertStaffCanUpdateBranchStock(
  staff: StaffAuthorizationContext,
  branchId: string,
): void {
  if (staff.roles.includes(ORGANIZATION_ROLE_KEYS.ADMIN)) {
    return;
  }
  if (staff.roles.includes(ORGANIZATION_ROLE_KEYS.MANAGER)) {
    try {
      assertBranchAccess(staff.roles, staff.assignedBranchIds, branchId);
      return;
    } catch {
      throw new StockError('STOCK_FORBIDDEN', 403, 'You do not have access to update this branch stock');
    }
  }
  throw new StockError('STOCK_FORBIDDEN', 403, 'Employees cannot update branch stock');
}
