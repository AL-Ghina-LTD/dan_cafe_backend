import type { OpenApiDocument } from './openApiTypes';

const TRY_IT_OUT_SERVER = {
  url: '/',
  description: 'Current host (Swagger / ngrok — use this for Try it out)',
} as const;

/** Prefer same-origin requests so Swagger works on localhost and ngrok tunnels. */
export function applySwaggerTryItOutServers(doc: OpenApiDocument): OpenApiDocument {
  const staticServers = Array.isArray(doc.servers)
    ? doc.servers.filter(
        (entry) =>
          typeof entry === 'object' &&
          entry !== null &&
          (entry as { url?: string }).url !== TRY_IT_OUT_SERVER.url,
      )
    : [];

  return {
    ...doc,
    servers: [TRY_IT_OUT_SERVER, ...staticServers],
  };
}
