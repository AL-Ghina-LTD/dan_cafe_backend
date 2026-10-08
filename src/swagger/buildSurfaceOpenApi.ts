import type { OpenApiComponents, OpenApiDocument } from './openApiTypes';
import { surfaceMetaById } from './surfaceMeta';
import type { SwaggerSurfaceId } from './surfacePathRegistry';
import { pathsForSurface } from './surfacePathRegistry';

type ComponentSection = keyof OpenApiComponents;

function parseComponentRef(ref: string): { section: ComponentSection; name: string } | null {
  const match = /^#\/components\/([^/]+)\/([^/]+)$/.exec(ref);
  if (!match) {
    return null;
  }
  const section = match[1] as ComponentSection;
  if (section !== 'schemas' && section !== 'parameters' && section !== 'responses' && section !== 'securitySchemes') {
    return null;
  }
  return { section, name: match[2] };
}

function collectRefs(value: unknown, refs: Set<string>): void {
  if (value === null || value === undefined) {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRefs(item, refs);
    }
    return;
  }
  if (typeof value !== 'object') {
    return;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (key === '$ref' && typeof nested === 'string') {
      refs.add(nested);
    } else {
      collectRefs(nested, refs);
    }
  }
}

function pruneComponents(
  masterComponents: OpenApiComponents | undefined,
  pathsSlice: Record<string, unknown>,
): OpenApiComponents | undefined {
  if (!masterComponents) {
    return undefined;
  }

  const neededRefs = new Set<string>();
  collectRefs(pathsSlice, neededRefs);

  const queue = [...neededRefs];
  while (queue.length > 0) {
    const ref = queue.pop()!;
    const parsed = parseComponentRef(ref);
    if (!parsed) {
      continue;
    }
    const sectionMap = masterComponents[parsed.section];
    if (!sectionMap || typeof sectionMap !== 'object') {
      continue;
    }
    const fragment = (sectionMap as Record<string, unknown>)[parsed.name];
    if (fragment === undefined) {
      continue;
    }
    const nestedRefs = new Set<string>();
    collectRefs(fragment, nestedRefs);
    for (const nested of nestedRefs) {
      if (!neededRefs.has(nested)) {
        neededRefs.add(nested);
        queue.push(nested);
      }
    }
  }

  const securitySchemeNames = collectSecuritySchemeNames(pathsSlice);

  const pruned: OpenApiComponents = {};
  for (const section of ['schemas', 'parameters', 'responses', 'securitySchemes'] as const) {
    const sectionMap = masterComponents[section];
    if (!sectionMap) {
      continue;
    }
    const out: Record<string, unknown> = {};
    for (const [name, fragment] of Object.entries(sectionMap)) {
      const refKey = `#/components/${section}/${name}`;
      const includeScheme =
        section === 'securitySchemes' && securitySchemeNames.has(name);
      if (neededRefs.has(refKey) || includeScheme) {
        out[name] = fragment;
      }
    }
    if (Object.keys(out).length > 0) {
      pruned[section] = out;
    }
  }

  return Object.keys(pruned).length > 0 ? pruned : undefined;
}

/** Operation `security` entries name schemes directly (not via $ref). */
function collectSecuritySchemeNames(pathsSlice: Record<string, unknown>): Set<string> {
  const names = new Set<string>();
  for (const pathItem of Object.values(pathsSlice)) {
    if (!pathItem || typeof pathItem !== 'object') {
      continue;
    }
    for (const operation of Object.values(pathItem as Record<string, unknown>)) {
      if (!operation || typeof operation !== 'object') {
        continue;
      }
      const security = (operation as { security?: Array<Record<string, unknown>> }).security;
      if (!Array.isArray(security)) {
        continue;
      }
      for (const requirement of security) {
        if (!requirement || typeof requirement !== 'object') {
          continue;
        }
        for (const schemeName of Object.keys(requirement)) {
          names.add(schemeName);
        }
      }
    }
  }
  return names;
}

function collectTagNames(pathsSlice: Record<string, unknown>): Set<string> {
  const tags = new Set<string>();
  for (const pathItem of Object.values(pathsSlice)) {
    if (!pathItem || typeof pathItem !== 'object') {
      continue;
    }
    for (const operation of Object.values(pathItem as Record<string, unknown>)) {
      if (!operation || typeof operation !== 'object') {
        continue;
      }
      const opTags = (operation as { tags?: string[] }).tags;
      if (Array.isArray(opTags)) {
        for (const tag of opTags) {
          tags.add(tag);
        }
      }
    }
  }
  return tags;
}

/** Build a standalone OpenAPI document for one Swagger surface. */
export function buildSurfaceOpenApiDocument(
  master: OpenApiDocument,
  surface: SwaggerSurfaceId,
): OpenApiDocument {
  const meta = surfaceMetaById(surface);
  const pathKeys = pathsForSurface(surface);
  const pathsSlice: Record<string, unknown> = {};
  for (const pathKey of pathKeys) {
    const item = master.paths[pathKey];
    if (item === undefined) {
      throw new Error(`Master OpenAPI missing path assigned to ${surface}: ${pathKey}`);
    }
    pathsSlice[pathKey] = item;
  }

  const usedTags = collectTagNames(pathsSlice);
  const tags = (master.tags ?? []).filter((tag) => usedTags.has(tag.name));

  return {
    openapi: master.openapi,
    info: {
      title: meta.infoTitle,
      description: meta.infoDescription,
      version: master.info.version,
    },
    servers: master.servers,
    tags,
    paths: pathsSlice,
    components: pruneComponents(master.components, pathsSlice),
  };
}
