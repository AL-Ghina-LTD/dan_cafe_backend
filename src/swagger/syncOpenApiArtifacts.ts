import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { buildSurfaceOpenApiDocument } from './buildSurfaceOpenApi';
import { clearMasterOpenApiCache, loadMasterOpenApiDocument } from './loadMasterOpenApi';
import { clearSurfaceOpenApiCache } from './openApiSurfaces';
import type { SwaggerSurfaceId } from './surfacePathRegistry';

const SURFACE_OUTPUT_FILES: Record<SwaggerSurfaceId, string> = {
  customer: 'customer.openapi.json',
  erp: 'erp.openapi.json',
  superAdmin: 'super-admin.openapi.json',
};

/** Writes generated surface specs and Flutter customer contract (`swagger.json`). */
export function syncOpenApiArtifacts(repoRoot: string = process.cwd()): void {
  clearMasterOpenApiCache();
  clearSurfaceOpenApiCache();
  const master = loadMasterOpenApiDocument();
  const swaggerDir = path.join(repoRoot, 'swagger');
  mkdirSync(swaggerDir, { recursive: true });

  for (const [surface, filename] of Object.entries(SURFACE_OUTPUT_FILES) as Array<
    [SwaggerSurfaceId, string]
  >) {
    const doc = buildSurfaceOpenApiDocument(master, surface);
    writeFileSync(path.join(swaggerDir, filename), `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
  }

  const customer = buildSurfaceOpenApiDocument(master, 'customer');
  writeFileSync(path.join(repoRoot, 'swagger.json'), `${JSON.stringify(customer, null, 2)}\n`, 'utf8');
}

if (require.main === module) {
  syncOpenApiArtifacts();
  console.log('OpenAPI surfaces synced (swagger/*.openapi.json + swagger.json customer contract).');
}
