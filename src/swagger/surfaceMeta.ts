import type { SwaggerSurfaceId } from './surfacePathRegistry';

export type SurfaceMeta = {
  id: SwaggerSurfaceId;
  /** Swagger UI dropdown label */
  displayName: 'Customer' | 'ERP' | 'Super Admin';
  /** Served JSON path */
  jsonPath: `/api-docs/${string}.json`;
  infoTitle: string;
  infoDescription: string;
};

export const SWAGGER_SURFACES: readonly SurfaceMeta[] = [
  {
    id: 'customer',
    displayName: 'Customer',
    jsonPath: '/api-docs/customer.json',
    infoTitle: 'Dan Cafe Customer API',
    infoDescription:
      'Customer mobile application (Flutter). Phone OTP authentication, branches, and branch menu. Tenant: production API hostname; local dev: X-Organization-Slug header.',
  },
  {
    id: 'erp',
    displayName: 'ERP',
    jsonPath: '/api-docs/erp.json',
    infoTitle: 'Dan Cafe ERP API',
    infoDescription:
      'Organization operational portal for ADMIN, MANAGER, and EMPLOYEE (email + password). Includes staff auth, branch/menu administration, and staff provisioning. Not the platform Super Admin.',
  },
  {
    id: 'superAdmin',
    displayName: 'Super Admin',
    jsonPath: '/api-docs/super-admin.json',
    infoTitle: 'Dan Cafe Platform Super Admin API',
    infoDescription:
      'Platform / SaaS owner APIs (organizations, provisioning, subscriptions). Separate from organization ADMIN. Only documented endpoints that exist today are included.',
  },
] as const;

export function surfaceMetaById(id: SwaggerSurfaceId): SurfaceMeta {
  const meta = SWAGGER_SURFACES.find((s) => s.id === id);
  if (!meta) {
    throw new Error(`Unknown swagger surface: ${id}`);
  }
  return meta;
}
