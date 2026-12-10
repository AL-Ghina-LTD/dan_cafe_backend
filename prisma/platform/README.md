# Legacy platform Prisma project (archived)

Dan Cafe uses a **single PostgreSQL database** (`prisma/organization/`).

These files remain for historical reference only. **Do not** run `prisma migrate deploy` against `prisma/platform/` on production.

If `organizations` / `organization_domains` already exist from an earlier dual-DB setup on the same instance, migration `20261210180000_tenant_identity_tables` in the organization project is idempotent.