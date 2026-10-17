import type { StaffAuthorizationContext } from '../middleware/authorization/loadStaffAuthorization';
import type { OrgAccessAuthContext } from '../modules/auth/jwt/orgAccessAuth.types';
import type { TenantContext } from '../tenant/types';

declare global {
  namespace Express {
    interface Request {
      /** Set by tenant resolver middleware (Step 2F). */
      tenant?: TenantContext;
      /** Set by orgAccessJwtMiddleware after valid organization access JWT. */
      orgAccessAuth?: OrgAccessAuthContext;
      staffAuth?: StaffAuthorizationContext;
      /** Set by requireCustomerMiddleware after DB-validated CUSTOMER session. */
      customerAuth?: { userId: string };
    }
  }
}

export {};
