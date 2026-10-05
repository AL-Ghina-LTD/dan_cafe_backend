/** Attached by orgAccessJwtMiddleware after successful Bearer verification. */
export interface OrgAccessAuthContext {
  userId: string;
  organizationId: string;
  organizationSlug: string;
  /** Informational only — protected routes must load roles from DB. */
  rolesFromJwt: string[];
}
