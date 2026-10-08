import { buildSurfaceOpenApiDocument } from './buildSurfaceOpenApi';
import { loadMasterOpenApiDocument } from './loadMasterOpenApi';
import type { OpenApiDocument } from './openApiTypes';
import type { SwaggerSurfaceId } from './surfacePathRegistry';

const surfaceCache = new Map<SwaggerSurfaceId, OpenApiDocument>();

export function getSurfaceOpenApiDocument(surface: SwaggerSurfaceId): OpenApiDocument {
  const cached = surfaceCache.get(surface);
  if (cached) {
    return cached;
  }
  const master = loadMasterOpenApiDocument();
  const doc = buildSurfaceOpenApiDocument(master, surface);
  surfaceCache.set(surface, doc);
  return doc;
}

export function clearSurfaceOpenApiCache(): void {
  surfaceCache.clear();
}
