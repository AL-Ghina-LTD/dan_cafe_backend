# Dan Cafe OpenAPI / Swagger

## Surfaces

Three **documentation** definitions (one HTTP implementation):

| Surface | Spec URL | Audience |
|---------|----------|----------|
| **Customer** | `/api-docs/customer.json` | Flutter customer app |
| **ERP** | `/api-docs/erp.json` | Organization ADMIN / MANAGER / EMPLOYEE portal |
| **Super Admin** | `/api-docs/super-admin.json` | Platform SaaS owner (platform routes only) |

Swagger UI: `/api-docs` — **Select a definition** dropdown (Customer, ERP, Super Admin).

## Source of truth

1. Edit **`source/openapi.master.json`** — full path inventory (all implemented APIs).
2. Assign each path in **`surfacePathRegistry.ts`** to one or more surfaces.
3. Run **`npm run openapi:sync`** — writes `swagger/*.openapi.json` and repo-root **`swagger.json`** (Customer contract for Flutter codegen).

Shared OpenAPI components are **pruned per surface** from the master document (no hand-duplicated schemas). **`securitySchemes` referenced by operation `security` (e.g. `bearerAuth`) are retained** even though they are not `$ref` links.
