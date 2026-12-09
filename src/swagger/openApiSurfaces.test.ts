import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildSurfaceOpenApiDocument } from './buildSurfaceOpenApi';
import { loadMasterOpenApiDocument } from './loadMasterOpenApi';
import { getSurfaceOpenApiDocument } from './openApiSurfaces';
import { SWAGGER_UI_URLS } from './swaggerUi';
import {
  MASTER_PATH_ASSIGNMENTS,
  pathsForSurface,
  type SwaggerSurfaceId,
} from './surfacePathRegistry';

function assertValidOpenApi3(doc: ReturnType<typeof getSurfaceOpenApiDocument>): void {
  assert.equal(doc.openapi, '3.0.3');
  assert.ok(doc.info.title.length > 0);
  assert.ok(typeof doc.paths === 'object');
}

describe('OpenAPI multi-surface Swagger', () => {
  it('master registry covers every master path exactly once in union', () => {
    const master = loadMasterOpenApiDocument();
    const masterPaths = Object.keys(master.paths).sort();
    const registryPaths = Object.keys(MASTER_PATH_ASSIGNMENTS).sort();
    assert.deepEqual(registryPaths, masterPaths);

    const union = new Set<string>();
    for (const [pathKey, surfaces] of Object.entries(MASTER_PATH_ASSIGNMENTS)) {
      assert.ok(surfaces.length >= 1, `${pathKey} must appear on at least one surface`);
      union.add(pathKey);
    }
    assert.equal(union.size, masterPaths.length);
  });

  it('Customer and ERP specs are valid OpenAPI 3', () => {
    for (const surface of ['customer', 'erp'] as const) {
      assertValidOpenApi3(getSurfaceOpenApiDocument(surface));
    }
  });

  it('Master OpenAPI version is 1.31.0', () => {
    const master = loadMasterOpenApiDocument();
    assert.equal(master.info.version, '1.31.0');
  });

  it('Customer roastery schema exposes bilingual Google listing fields', () => {
    const doc = getSurfaceOpenApiDocument('customer');
    const roastery = doc.components?.schemas?.DanServicesRoasteryData as
      | { required?: string[]; properties?: Record<string, unknown> }
      | undefined;
    assert.ok(roastery);
    assert.ok(roastery.required?.includes('googleListingName'));
    assert.ok(roastery.required?.includes('googleListingNameEn'));
    assert.ok(roastery.required?.includes('googleListingNameAr'));
  });

  it('Customer contains customer APIs and excludes admin staff CRUD', () => {
    const paths = Object.keys(getSurfaceOpenApiDocument('customer').paths);
    assert.ok(paths.includes('/api/auth/customer/otp/request'));
    assert.ok(paths.includes('/api/mobile-config'));
    assert.ok(paths.includes('/api/branches/{branchId}/menu'));
    assert.ok(paths.includes('/api/branches/{branchId}/products/latest'));
    assert.ok(paths.includes('/api/branches/{branchId}/products/best-selling'));
    assert.ok(paths.includes('/api/orders'));
    assert.ok(paths.includes('/api/membership'));
    assert.ok(paths.includes('/api/me/device-tokens'));
    assert.ok(paths.includes('/api/me/notification-preferences'));
    assert.ok(paths.includes('/api/loyalty'));
    assert.ok(paths.includes('/api/loyalty/transactions'));
    assert.ok(paths.includes('/api/cup-rewards'));
    assert.ok(paths.includes('/api/customer/services'));
    assert.ok(paths.includes('/api/customer/services/enquiries'));
    assert.ok(paths.includes('/api/customer/services/crops/{id}'));
    assert.ok(paths.includes('/api/customer/favourites'));
    assert.ok(paths.includes('/api/customer/favourites/{productId}'));
    assert.ok(paths.includes('/api/branches/{branchId}/menu'));
    assert.ok(!paths.includes('/api/staff/services/enquiries'));
    assert.ok(!paths.includes('/api/admin/membership/lookup'));
    assert.ok(!paths.includes('/api/admin/staff'));
    assert.ok(!paths.includes('/api/admin/orders'));
    assert.ok(!paths.includes('/api/auth/staff/login'));
    assert.ok(!paths.includes('/api/admin/settings/business'));
    assert.ok(!paths.includes('/api/admin/settings/business/audits'));
  });

  it('Customer surface retains bearerAuth for secured operations', () => {
    const doc = getSurfaceOpenApiDocument('customer');
    const bearer = doc.components?.securitySchemes?.bearerAuth as
      | Record<string, unknown>
      | undefined;
    assert.ok(bearer);
    assert.equal(bearer.type, 'http');
    assert.equal(bearer.scheme, 'bearer');

    const meGet = (doc.paths['/api/auth/me'] as { get?: { security?: unknown } })?.get;
    assert.deepEqual(meGet?.security, [{ bearerAuth: [] }]);

    const logoutPost = (doc.paths['/api/auth/logout'] as { post?: { security?: unknown } })
      ?.post;
    assert.deepEqual(logoutPost?.security, [{ bearerAuth: [] }]);

    const listBranches = (doc.paths['/api/branches'] as { get?: { security?: unknown } })?.get;
    assert.equal(listBranches?.security, undefined);
  });

  it('ERP contains staff/operational APIs and excludes customer OTP', () => {
    const paths = Object.keys(getSurfaceOpenApiDocument('erp').paths);
    assert.ok(paths.includes('/api/auth/staff/login'));
    assert.ok(paths.includes('/api/admin/staff'));
    assert.ok(paths.includes('/api/admin/orders'));
    assert.ok(paths.includes('/api/staff/services/enquiries'));
    assert.ok(paths.includes('/api/staff/services/enquiries/{id}'));
    assert.ok(!paths.includes('/api/orders'));
    assert.ok(!paths.includes('/api/customer/services'));
    assert.ok(!paths.includes('/api/auth/customer/otp/request'));
    assert.ok(!paths.includes('/api/auth/me'));
    assert.ok(paths.includes('/api/admin/settings/business'));
    assert.ok(paths.includes('/api/admin/settings/business/audits'));
    assert.ok(paths.includes('/api/admin/settings/geofence'));
    assert.ok(paths.includes('/api/admin/membership/lookup'));
    assert.ok(!paths.includes('/api/membership'));
    assert.ok(!paths.includes('/api/me/device-tokens'));
  });

  it('shared auth endpoints appear on Customer and ERP', () => {
    for (const shared of ['/api/auth/token/refresh', '/api/auth/logout']) {
      assert.ok(pathsForSurface('customer').includes(shared));
      assert.ok(pathsForSurface('erp').includes(shared));
    }
  });

  it('health appears on Customer and ERP', () => {
    for (const surface of ['customer', 'erp'] as const) {
      assert.ok(pathsForSurface(surface).includes('/api/health'));
    }
  });

  it('each surface document is standalone (components refs resolve)', () => {
    const master = loadMasterOpenApiDocument();
    for (const surface of ['customer', 'erp'] as SwaggerSurfaceId[]) {
      const doc = buildSurfaceOpenApiDocument(master, surface);
      const raw = JSON.stringify(doc);
      const refs = [...raw.matchAll(/"#\/components\/[^"]+"/g)].map((m) => m[0].slice(1, -1));
      for (const ref of refs) {
        const match = /^#\/components\/([^/]+)\/([^/]+)$/.exec(ref);
        assert.ok(match, ref);
        const section = match[1] as keyof NonNullable<typeof doc.components>;
        const name = match[2];
        const sectionMap = doc.components?.[section] as Record<string, unknown> | undefined;
        assert.ok(sectionMap?.[name], `${surface} missing component ${ref}`);
      }
    }
  });

  it('Swagger UI exposes Customer and ERP definitions', () => {
    assert.equal(SWAGGER_UI_URLS.length, 2);
    const names = SWAGGER_UI_URLS.map((u) => u.name).sort();
    assert.deepEqual(names, ['Customer', 'ERP']);
    assert.ok(SWAGGER_UI_URLS.some((u) => u.url === '/api-docs/customer.json'));
    assert.ok(SWAGGER_UI_URLS.some((u) => u.url === '/api-docs/erp.json'));
  });
});