import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Express, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';

function loadOpenApiSpec(): Record<string, unknown> {
  const specPath = path.join(process.cwd(), 'swagger.json');
  const raw = readFileSync(specPath, 'utf8');
  return JSON.parse(raw) as Record<string, unknown>;
}

/** Interactive OpenAPI UI for local/manual testing (spec: repo-root `swagger.json`). */
export function mountSwaggerUi(app: Express): void {
  app.get('/api-docs.json', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(loadOpenApiSpec());
  });

  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
      customSiteTitle: 'Dan Cafe API',
      swaggerOptions: {
        url: '/api-docs.json',
        persistAuthorization: true,
        tryItOutEnabled: true,
      },
    }),
  );
}
