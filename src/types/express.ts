import type { StaffAuthorizationContext } from '../auth/authorization/loadStaffAuthorization';
import type { OrgAccessAuthContext } from '../auth/jwt/orgAccessAuth.types';
import type { TenantContext } from '../tenant/types';

declare global {
  namespace Express {
    interface Request {
      /** Set by tenant resolver middleware (Step 2F). */
      tenant?: TenantContext;
      /** Set by orgAccessJwtMiddleware after valid organization access JWT. */
      orgAccessAuth?: OrgAccessAuthContext;
      staffAuth?: StaffAuthorizationContext;
    }
  }
}

export {};
