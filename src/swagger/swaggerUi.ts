import type { Express, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';

import { getSurfaceOpenApiDocument } from './openApiSurfaces';
import { applySwaggerTryItOutServers } from './swaggerServers';
import { SWAGGER_SURFACES } from './surfaceMeta';
import type { SwaggerSurfaceId } from './surfacePathRegistry';

function sendSurfaceSpec(surface: SwaggerSurfaceId) {
  return (_req: Request, res: Response): void => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(applySwaggerTryItOutServers(getSurfaceOpenApiDocument(surface)));
  };
}

export const SWAGGER_UI_URLS = SWAGGER_SURFACES.map((surface) => ({
  url: surface.jsonPath,
  name: surface.displayName,
}));

/** swagger-ui-express accepts `{ name, url }[]`; bundled @types only declare `string[]`. */
type SwaggerUiMultiSpecSetupOptions = {
  customSiteTitle?: string;
  explorer?: boolean;
  swaggerUrls?: Array<{ name: string; url: string }>;
  swaggerOptions?: Record<string, unknown>;
};

export const SWAGGER_UI_SETUP_OPTIONS: SwaggerUiMultiSpecSetupOptions = {
  customSiteTitle: 'Dan Cafe API',
  explorer: true,
  swaggerUrls: SWAGGER_UI_URLS,
  swaggerOptions: {
    'urls.primaryName': 'Customer',
    persistAuthorization: true,
    tryItOutEnabled: true,
  },
};

/** Interactive OpenAPI UI with Customer / ERP / Super Admin definitions. */
export function mountSwaggerUi(app: Express): void {
  app.get('/api-docs/customer.json', sendSurfaceSpec('customer'));
  app.get('/api-docs/erp.json', sendSurfaceSpec('erp'));
  app.get('/api-docs/super-admin.json', sendSurfaceSpec('superAdmin'));

  /** Legacy alias — Customer contract (Flutter). */
  app.get('/api-docs.json', sendSurfaceSpec('customer'));

  // swagger-ui-express enables the "Select a definition" control via top-level
  // `swaggerUrls` (or `explorer: true`). `swaggerOptions.urls` alone is merged into
  // Swagger UI but does NOT set explorer mode — CSS hides the selector.
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(undefined, SWAGGER_UI_SETUP_OPTIONS as unknown as Record<string, unknown>),
  );
}
