import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { OpenApiDocument } from './openApiTypes';

let cachedMaster: OpenApiDocument | null = null;

function resolveMasterSpecPath(): string {
  const candidates = [
    path.join(process.cwd(), 'src/swagger/source/openapi.master.json'),
    path.join(process.cwd(), 'dist/swagger/source/openapi.master.json'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

/** Full API inventory used to derive Customer / ERP / Super Admin specs. */
export function loadMasterOpenApiDocument(): OpenApiDocument {
  if (cachedMaster) {
    return cachedMaster;
  }
  const specPath = resolveMasterSpecPath();
  const raw = readFileSync(specPath, 'utf8');
  cachedMaster = JSON.parse(raw) as OpenApiDocument;
  return cachedMaster;
}

/** Test helper — bypass in-memory cache between cases. */
export function clearMasterOpenApiCache(): void {
  cachedMaster = null;
}
