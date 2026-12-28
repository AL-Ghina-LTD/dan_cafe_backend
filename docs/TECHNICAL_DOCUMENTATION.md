# Dan Cafe � Master Technical Documentation

> **Maintainer rule:** Update this document whenever anything changes in APIs, database schema (Prisma models/migrations), business rules, authentication, environment variables, architecture decisions, modules, or important configuration. A new backend developer should be able to onboard from this file plus the codebase.

**Last updated:** 2026-10-20  
**Repository:** `dan_cafe_backend`  
**Documentation version:** 1.34.0 (L4 loyalty wallet + earn on **COMPLETED** **implemented**; redemption/reversal — **PLANNED**)


---------------

## Table of contents

1. [Project overview](#1-project-overview)
2. [Current V1 scope](#2-current-v1-scope)
3. [Future vision](#3-future-vision)
4. [Approved architecture](#4-approved-architecture)
5. [Current backend technology](#5-current-backend-technology)
6. [Current repository structure](#6-current-repository-structure)
7. [Current database state](#7-current-database-state)
8. [Current APIs](#8-current-apis)
9. [Development strategy](#9-development-strategy)
10. [Future documentation sections](#10-future-documentation-sections)
11. [Documentation maintenance rule](#11-documentation-maintenance-rule)
12. [Database design V1](#12-database-design-v1)
    - [12.1 Platform database](#121-platform-database)
    - [12.2 Organization database](#122-organization-database)
    - [12.3 Entity relationships (Mermaid)](#123-entity-relationships-mermaid)
    - [12.4 Cross-cutting decisions](#124-cross-cutting-decisions)
    - [12.5 Transition from current database](#125-transition-from-current-database)
15. [Tenant / organization resolution (Step 2C)](#15-tenant--organization-resolution-step-2c)
16. [Tenant resolution implementation (Step 2F)](#16-tenant-resolution-implementation-step-2f)
17. [Module 1 � Authentication & Users (AUTH-1)](#17-module-1--authentication--users-auth-1)
    - [15.1 Production resolution (hostname)](#151-production-resolution-hostname)
    - [15.2 `organization_domains`](#152-organization_domains)
    - [15.3 Local development resolution](#153-local-development-resolution)
    - [15.4 JWT and tenant binding](#154-jwt-and-tenant-binding)
    - [15.5 Request processing order](#155-request-processing-order)
    - [15.6 Database connection resolution](#156-database-connection-resolution)
    - [15.7 Organization Prisma client manager](#157-organization-prisma-client-manager)
    - [15.8 Security rules](#158-security-rules)
    - [15.9 Data placement](#159-data-placement)
    - [15.10 Client surfaces (mobile, ERP)](#1510-client-surfaces-mobile-erp)
    - [15.11 Future authentication APIs](#1511-future-authentication-apis)
    - [15.12 Superseded recommendations](#1512-superseded-recommendations)
29. [ORDERS V1 — design + Phase A implementation](#29-orders-v1--finalized-design--implementation-plan)

---

## 1. Project overview

Dan Cafe is a cafe/restaurant platform. **V1** focuses on Dan Cafe as the first tenant while laying groundwork for a multi-organization product.

| Surface | Role | Status (V1) |
|--------|------|-------------|
| **Customer Flutter app** | Mobile app for customers: browse menu, select branch, schedule pickup, loyalty (planned), account | In active development (`dan_cafe_new_app` in monorepo workspace) |
| **Branch responsive web** | Branch staff: orders, availability, operational tasks | Planned; not in backend yet |
| **Admin panel** | Organization-level administration (Dan Cafe admin; later per-org admins) | Planned; not in backend yet |
| **Node.js backend** | Single API: customer app and ERP (ADMIN / MANAGER / EMPLOYEE) | **This repository** � foundation in place |

The backend is the source of truth for business data, authentication (as modules grow), and the **OpenAPI contract** at `swagger.json` used by Flutter codegen.

---

## 2. Current V1 scope

What Dan Cafe V1 is intended to deliver (product scope; implementation progresses module by module):

- Customer accounts (register, login, profile).
- **Branches:** list branches, suggest nearest branch, customer confirms/changes pickup branch.
- **Menu/products:** central catalog with **branch-specific availability** (in stock / out of stock per branch).
- **Orders:** entire order fulfilled by **one branch**; customer selects **pickup time** (scheduled pickup, not delivery).
- **Payments** (as agreed in product spec).
- **Loyalty / cup rewards** (as enabled for Dan Cafe).
- Branch-facing and admin-facing APIs/UI as phased deliverables.

**Explicitly out of V1 (prepare architecture only):**

- Multi-branch order splitting for pickup.
- Delivery routing and cross-branch fulfillment.
- Full ERP (inventory, payroll, etc.) � future modules.
- Automated provisioning of new organization databases at scale (foundation first).

---

## 3. Future vision

Long-term direction (approved with client; not all built in V1):

| Theme | Description |
|-------|-------------|
| **Full ERP expansion** | Inventory, employees, operations, reporting � modular add-ons per organization. |
| **Multi-organization SaaS** | Sell the platform to other cafe/restaurant brands. |
| **One shared codebase** | One Node.js application; no fork-per-customer. |
| **Platform Super Admin** | Manage organizations, status, subscriptions, and which modules each org may use. |
| **Separate PostgreSQL database per organization** | Strong data isolation: each org�s users, branches, orders, loyalty, ERP data live in its own DB. |
| **Organization-specific features** | Feature flags / module toggles per organization (e.g. Loyalty on, Delivery off). |

Customer-facing proposal reference: *Dan Cafe Future Platform Architecture Proposal* (client PDF).

---

## 4. Approved architecture

### 4.1 High-level tenancy model

```
                    PLATFORM (Super Admin)
                              |
                    Platform / Super Admin DB
                    (organizations, features,
                     subscriptions, DB refs, platform admins)
                              |
          +-------------------+-------------------+
          |                   |                   |
    Dan Cafe DB         Future Org B DB     Future Org C DB
    (all Dan branches   (isolated business  (isolated business
     share this DB)      data)               data)
```

- **Platform database:** metadata and control plane only � not Dan Cafe customer order rows mixed with another brand.
- **Organization database:** all business entities for that company (users, branches, products, orders, payments, loyalty, future ERP).
- **Request path (target):** identify tenant from **trusted API hostname** (production) or dev-only slug header ? Platform DB ? resolve connection ? same application logic against that org�s database (�15).

### 4.2 Dan Cafe within one organization

All Dan Cafe **branches** share the **Dan Cafe organization database**. Branch-specific behavior uses `branchId` (and branch-product availability), not separate databases per branch.

### 4.3 Pickup and availability rules (V1)

1. App may **auto-select nearest branch**; customer may **change branch**.
2. Menu/availability reflects **selected branch** only.
3. **Whole order** belongs to **one branch** (no splitting items across branches for pickup).
4. If an item is unavailable at the selected branch, UX should guide switching branch (not silent cross-branch fulfillment).
5. Customer selects **pickup time**; no delivery engine in V1.

### 4.4 Approved backend code architecture (2026-10-06 refactor)

Structure + HTTP validation cleanup only — **no API contract, database, or business-rule changes** were intended in this refactor.

| Layer | Location | Responsibility |
|-------|----------|----------------|
| **Controllers** | `src/controller/{admin,staff,customer}/…` (+ shared `controller/auth`, `health`) | Thin HTTP: tenant/auth context, call modules, JSON responses |
| **Routes** | `src/routes/{admin,customer}/…`, `auth.route.ts`, `health.route.ts` | Mount paths, middleware chains (JWT, RBAC, Joi validation) |
| **Joi schemas** | `src/schema/{auth,branches,menu}/…` | HTTP input validation (body, query, params) |
| **Middleware** | `src/middleware/{auth,authorization,validation,error}/…` | JWT, staff RBAC, reusable Joi validator, shared domain error helper |
| **Modules** | `src/modules/{auth,branches,menu}/…` | Shared business/domain logic (single copy per domain — not duplicated per role) |
| **Tenant** | `src/tenant/` | Hostname/slug resolution, org Prisma registry |
| **Config / types** | `src/config/`, `src/types/` | Platform DB client, Express request augmentation |
| **Prisma schemas** | `prisma/platform/`, `prisma/organization/` | Migrations unchanged; `src/prisma/` reserved for runtime helpers only |

**Validation standard:** [Joi](https://joi.dev/) (`joi@^18`) + `validateRequest()` is the **single HTTP input validation path** on protected routes. Controllers consume validated `req.body` / `req.query` — they do not re-run `parse*Body()` when Joi already ran. **`applyManagerBranchUpdateAuthorization`** and similar helpers enforce authorization/business rules after Joi. Staff login uses `schema/auth/staffAuth.schema.ts`. Shared controller errors: `middleware/error/controllerError.ts` (`sendControllerError`).

**Role separation:** Admin, staff, and customer differ at **routes/controllers/authorization**; branch/menu/auth business services live once under `src/modules/`.

---

## 5. Current backend technology

| Component | Choice | Notes |
|-----------|--------|--------|
| Runtime | Node.js 20 (Docker), local dev flexible | `Dockerfile` uses `node:20-alpine` |
| Language | TypeScript | Compiled to `dist/` via `tsc` |
| HTTP | Express **5** | `express@^5.2.1` |
| Request validation | **Joi** | `joi@^18` — centralized under `src/schema/` + `validateRequest` middleware |
| Database | PostgreSQL **16** | Via Docker Compose `postgres:16-alpine` |
| ORM | **Prisma 7** | Driver adapter `@prisma/adapter-pg` + `pg` pool |
| Prisma project | **Single** � `prisma/organization/` | One schema, one migration chain, one DB on Render |
| Generated client | `@prisma/client-organization` | Singleton in `src/config/database.ts` |
| Config | `prisma/organization/prisma.config.ts` | Root `prisma.config.ts` re-exports organization config |
| Legacy | `prisma/platform/` (archived) | **Do not** migrate deploy; see `prisma/platform/README.md` |
| Auth (current) | **bcryptjs** (password hashing), **jsonwebtoken** (JWT on login) | JWT verification middleware **not wired yet** for protected routes |
| Containerization | Docker + Compose | API runs migrations on start: `prisma migrate deploy` |
| API contract | OpenAPI 3 � **`swagger.json`** | Must stay in sync with routes for Flutter |
| Real-time | **Socket.IO** (`socket.io`) | Phase 1 foundation under `src/sockets/` — auth, tenant, rooms; order emits in Phase 2 |
| Planned | **Redis** (cache, sessions, rate limits, queues, Socket.IO adapter scaling) | Not in dependencies yet |

### 5.1 Scripts (`package.json`)

| Script | Purpose |
|--------|---------|
| `npm run dev` | Nodemon + ts-node on `src/index.ts` |
| `npm run build` | TypeScript ? `dist/` |
| `npm start` | `node dist/index.js` |
| `npm run dev:db` | `docker compose up -d db` |
| `postinstall` | `npm run prisma:generate` |
| `npm run prisma:generate` | Prisma client from `prisma/organization/schema.prisma` |
| `npm run prisma:migrate` | Local dev | `prisma migrate dev` |
| `npm run prisma:deploy` | CI/Docker/Render | `prisma migrate deploy` before API start |
| `npm run prisma:validate` | Schema validate | |
| `npm run prisma:seed` | Roles, tenant identity, Dan Services catalogue, optional ERP admin |
| `npm run prisma:seed:external` | Seed against Render via SSL external URL |
| `npm run db:status` | Read-only row counts before migrate | `scripts/checkDatabaseBeforeMigrate.mjs` |

### 5.2 Environment variables (known from code & Compose)

| Variable | Used by | Purpose |
|----------|---------|---------|
| **`DATABASE_URL`** | Prisma, `src/config/database.ts` | **Single** PostgreSQL connection (Render internal URL in production) |
| `ORGANIZATION_DATABASE_URL` | Deprecated alias | Optional transition fallback for Prisma/seed scripts |
| `PLATFORM_API_HOSTNAMES` | `seedTenantIdentity` | Comma-separated API hostnames for `organization_domains` |
| `JWT_SECRET` | Login | Signing JWTs; required for login to succeed |
| `PORT` | `src/index.ts` | HTTP port (default `3000`; local dev often `3001`) |
| `NODE_ENV` | Prisma singleton pattern | e.g. `development` vs `production` |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Docker Compose `db` service | Local Postgres (default DB name `dan_cafe`) |
| `DOCKER_API_PORT` | Docker Compose `api` service | Host port mapped to container `3000` |
| `TRUST_PROXY` | `src/server.ts` | Reverse-proxy trust in every environment (e.g. `1` or `true`): trusted hostname and real client IP for OTP limits |
| `TENANT_RESOLVER_MODE` | `src/tenant/tenantMode.ts` | Optional `slug-header` to allow dev slug override outside strict `development` |

See **`.env.example`** for local variable names (no secret values committed).

> **Security:** Never commit `.env`. Do not document secret values in this file.

---

## 6. Current repository structure

```
dan_cafe_backend/
??? docs/
?   ??? TECHNICAL_DOCUMENTATION.md   # This file
??? prisma/
?   ??? organization/
?   ?   ??? schema.prisma            # Org DB models (User only for now)
?   ?   ??? prisma.config.ts
?   ?   ??? migrations/              # init_user + future org migrations
?   ??? platform/
?       ??? schema.prisma            # Platform DB models (4 tables)
?       ??? prisma.config.ts
?       ??? migrations/              # init_platform
??? src/
?   ??? index.ts                     # Entry: dotenv, DB connect, listen
?   ??? server.ts                    # Express app, JSON parser, route mounts
?   ??? config/
?   ?   ?   ??? db.ts                    # Legacy org PrismaClient (/api/user)
?   ?   ??? platformDb.ts            # Platform PrismaClient singleton
?   ??? tenant/                      # Step 2F resolver, registry, middleware
?   ??? shutdown.ts                  # Graceful disconnect (platform + registry + legacy)
?   ??? routes/
?   ?   ??? index.ts                 # Re-exports route modules
?   ?   ??? user.route.ts            # /api/user/*
?   ??? controller/
?   ?   ??? client/                  # Customer-app controllers
?   ?       ??? user.controller.ts
?   ??? types/
?       ??? express.ts               # Augments Request with optional user.id
??? swagger.json                     # OpenAPI 3 � Flutter codegen source
??? docker-compose.yml               # db + api services
??? Dockerfile                       # Build, migrate deploy, start API
??? prisma.config.ts                 # Prisma 7 project config
??? package.json
??? tsconfig.json
??? dist/                            # Compiled JS (gitignored in normal workflow)
??? .cursor/rules/
    ??? dan-cafe-backend.mdc         # Agent/human coding standards
```

**Folders planned but not present yet:** `src/services/`, `src/validators/`, `src/utils/`, `controller/branch/`, `controller/admin/`.

**MVC convention (from project rules):**

- Routes ? HTTP only  
- Controllers ? request/response  
- Services + Prisma ? business logic and persistence  

---

## 7. Current database state

### 7.1 Dual Prisma architecture (implemented Step 1)

| Project | Schema file | Generated client import | PostgreSQL purpose |
|---------|-------------|-------------------------|-------------------|
| **Organization** | `prisma/organization/schema.prisma` | `@prisma/client-organization` | Per-tenant business data (Dan Cafe today) |
| **Platform** | `prisma/platform/schema.prisma` | `@prisma/client-platform` | Tenancy control plane |

**Runtime wiring (Step 2F):**
- **Legacy:** `src/config/db.ts` � singleton org client for **`/api/user/*` only** (not tenant-aware).
- **Platform:** `src/config/platformDb.ts` � singleton platform client (`PLATFORM_DATABASE_URL`) for tenant resolution.
- **Per-tenant org DB:** `OrganizationPrismaRegistry` � cached org `PrismaClient` per `organizationId` on `req.tenant.organizationPrisma` for non-legacy routes.

### 7.2 Organization Prisma models (current)

| Model | SQL table | Purpose |
|-------|-----------|---------|
| `OrganizationUser` | `users` | Auth identity (customers + staff) � �17 |
| `Role` | `roles` | RBAC catalog |
| `UserRole` | `user_roles` | User ? role assignments |
| `OtpChallenge` | `otp_challenges` | Hashed phone OTP (Postgres V1) |
| `RefreshToken` | `refresh_tokens` | Hashed refresh sessions + rotation |

**Enums:** `OrganizationUserStatus`, `OtpChallengePurpose`, `OtpDeliveryChannel`, `RefreshTokenAuthMethod`.

**Partial unique indexes** on `users.phone_e164` and `users.email` (active rows only) exist in migration SQL; not expressible in Prisma schema � do not drop in future diffs.

### 7.3 Platform Prisma models (current)

| Model | SQL table | Purpose |
|-------|-----------|---------|
| `Organization` | `organizations` | Tenant registry |
| `OrganizationDomain` | `organization_domains` | Hostname ? organization (tenant resolution data) |
| `OrganizationFeature` | `organization_features` | Module toggles per org |
| `OrganizationDatabaseConfig` | `organization_database_configs` | Org DB connection metadata |
| `PlatformAdmin` | `platform_admins` | Super-admin identities |

Field names and relationships match **�12.1** (snake_case columns via `@map`).

### 7.4 Migrations

**Organization** (`prisma/organization/migrations/`)

| Migration | Description |
|-----------|-------------|
| `20261003200609_init_user` | Creates `"User"` table (unchanged SQL; **moved** from legacy `prisma/migrations/`) |
| `20261004230000_add_organization_auth` | Auth tables: `users`, `roles`, `user_roles`, `otp_challenges`, `refresh_tokens` + enums + partial uniques | **Applied** to `dan_cafe` (2026-10-04, AUTH-2) |

**Platform** (`prisma/platform/migrations/`)

| Migration | Description | Local apply status (Step 2A) |
|-----------|-------------|------------------------------|
| `20261004203000_init_platform` | Creates platform tables, indexes, FKs | **Applied** to `dan_cafe_platform` (2026-10-04) |
| `20261004223000_add_organization_domains` | Enums `OrganizationDomainPurpose` / `OrganizationDomainStatus`; table `organization_domains` | **Applied** to `dan_cafe_platform` (2026-10-04, Step 2E) |

Lock files: `migration_lock.toml` in each migrations folder (`postgresql`).

**Migration history preservation:** Organization migration **names and SQL are unchanged** � only the folder path changed. Existing `_prisma_migrations` rows in the Dan Cafe database remain valid.

**Organization DB (`dan_cafe`) � verified Step 2A:** tables `User`, `_prisma_migrations`; one applied migration `20261003200609_init_user`. **Not reset or recreated.**

**Platform DB (`dan_cafe_platform`) � Step 2A/2B:**

| Table | Rows (after Step 2E) | Notes |
|-------|----------------------|--------|
| `organizations` | **1** | Dan Cafe (`slug = dan-cafe`) |
| `organization_domains` | **1** | Dan Cafe API dev hostname only (�13.4) |
| `organization_features` | 0 | Not seeded |
| `organization_database_configs` | **0** | Deferred � �13.4, �14 |
| `platform_admins` | 0 | Not seeded |
| `_prisma_migrations` | **2** | `init_platform`, `add_organization_domains` |

**Dan Cafe `organizations` row (seeded):** `slug` `dan-cafe`; `legal_name` / `display_name` `Dan Cafe`; `default_locale` `ar-SA`; `default_timezone` `Asia/Riyadh`; `default_currency_code` `SAR`; `status` `ACTIVE`; `contact_email` / `logo_url` / `deleted_at` null. UUID `id` assigned on first seed; stable on re-run (upsert on `slug`). Local id: `3d01f6ff-e90e-4981-84e1-b5533f7c5615`.


**Organization DB row counts (AUTH-2, local `dan_cafe`):**

| Table | Rows (after seed) | Notes |
|-------|-------------------|--------|
| `"User"` | 0 | Legacy � retained |
| `users` | 0 | No auth users yet |
| `roles` | **4** | Seeded role keys |
| `user_roles` | 0 | |
| `otp_challenges` | 0 | |
| `refresh_tokens` | 0 | |
| `_prisma_migrations` | **2** | `init_user`, `add_organization_auth` |

**Dan Cafe `organization_domains` row (seeded, Step 2E):** `hostname` **`api.dan-cafe.local`** (development placeholder � **production API hostname TBD**; not a configured public domain); `purpose` `API`; `status` `ACTIVE`; `is_primary` `true`; FK to Dan Cafe `organizations.id`. Idempotent `upsert` on unique `hostname`; re-run does not duplicate.

### 7.5 Runtime PostgreSQL (local Docker)

| Database | Purpose | Local dev name (current) | Connection env var |
|----------|---------|--------------------------|-------------------|
| Organization | Dan Cafe business data | **`dan_cafe`** | `ORGANIZATION_DATABASE_URL` (fallback: `DATABASE_URL`) |
| Platform | Tenancy control plane | **`dan_cafe_platform`** | `PLATFORM_DATABASE_URL` |

- Create platform DB once on the Postgres instance: `CREATE DATABASE dan_cafe_platform;` (Step 2A done on local Docker).
- Default host port: `5433` ? container `5432` (`POSTGRES_PORT`).
- Volume: `postgres_data` for persistence.
- Target org rename **`org_dan_cafe`** per �12 � not executed in Step 2A.

### 7.6 Deployment note

Docker CMD runs **one** deploy command, then starts the API:

`npx prisma migrate deploy --config prisma/organization/prisma.config.ts`

Set **`DATABASE_URL`** on Render (Internal Database URL). Run **`npm run db:status`** against the target DB before first deploy to confirm whether the instance is empty or already has business rows.

Tenant tables `organizations` / `organization_domains` ship in migration `20261210180000_tenant_identity_tables` (idempotent if legacy platform SQL already ran on the same instance). Seed with **`npm run prisma:seed`** (or `prisma:seed:external` from a laptop) for Dan Cafe org row + API domains + roles.

**Historical note:** Dual-DB platform migrations live under `prisma/platform/` (archived). Do not run platform `migrate deploy` on production.

---

## 8. Current APIs

**Customer authentication:** unified phone OTP only — `POST /api/auth/customer/otp/request` then `POST /api/auth/customer/otp/verify` (register-or-login in one flow).

**Global middleware:** `express.json()`; **`tenantResolverMiddleware`** on all routes except skip prefixes (`/api/health`, `/api/platform`, `/api-docs`) — see section 16.

**Legacy retirement (2026-10-05):** Removed `POST /api/user/create-account`, `POST /api/user/login`, `GET /api/user/get-user`, and global `src/config/db.ts`. Dropped empty legacy `"User"` table (migration `20261005014500_drop_legacy_user_table`).

| Tag (Swagger) | Method | Path | Tenant |
|---------------|--------|------|--------|
| Health | `GET` | `/api/health` | No |
| CustomerAuth | `POST` | `/api/auth/customer/otp/request` | **Required** |
| CustomerAuth | `POST` | `/api/auth/customer/otp/verify` | **Required** |
| AdminStaff | `GET/POST` | `/api/admin/staff` | **Required** + Bearer + **ADMIN** |
| AdminStaff | `GET/PUT` | `/api/admin/staff/:staffId` | **Required** + Bearer + **ADMIN** |
| AdminStaff | `PATCH` | `/api/admin/staff/:staffId/status` | **Required** + Bearer + **ADMIN** |
| AdminStaff | `PUT` | `/api/admin/staff/:staffId/branches` | **Required** + Bearer + **ADMIN** |
| CustomerOrders | `POST` | `/api/orders` | **Required** + Bearer **CUSTOMER** + `Idempotency-Key` |
| CustomerOrders | `GET` | `/api/orders` | **Required** + Bearer **CUSTOMER** |
| CustomerOrders | `GET` | `/api/orders/:orderId` | **Required** + Bearer **CUSTOMER** (own orders only) |
| AdminOrders | `GET` | `/api/admin/orders` | **Required** + Bearer **ADMIN/MANAGER/EMPLOYEE** (branch scope) |
| AdminOrders | `GET` | `/api/admin/orders/:orderId` | **Required** + Bearer **ADMIN/MANAGER/EMPLOYEE** (branch scope) |
| AdminOrders | `DELETE` | `/api/admin/orders/:orderId` | **Required** + Bearer **ADMIN** only (permanent delete; ledger reversal) |
| AdminBranchStock | `GET` | `/api/admin/branches/:branchId/stock` | **Required** + Bearer **ADMIN/MANAGER/EMPLOYEE** (branch scope) |
| AdminBranchStock | `PUT` | `/api/admin/branches/:branchId/stock/:productId` | **Required** + Bearer **ADMIN/MANAGER** (branch scope) |
| CustomerOrders | `POST` | `/api/orders/:orderId/cancel` | **Required** + Bearer **CUSTOMER** (own order; ≤3 min) |
| CustomerOrders | `POST` | `/api/orders/:orderId/cancellation-request` | **Required** + Bearer **CUSTOMER** (own order; after 3 min) |
| CustomerDeviceTokens | `POST` / `DELETE` | `/api/me/device-tokens` | **Required** + Bearer **CUSTOMER** |
| CustomerNotificationPreferences | `GET` / `PATCH` | `/api/me/notification-preferences` | **Required** + Bearer **CUSTOMER** |
| AdminOrders | `POST` | `/api/admin/orders/:orderId/accept` | **Required** + Bearer **ADMIN/MANAGER/EMPLOYEE** (branch scope) |
| AdminOrders | `POST` | `/api/admin/orders/:orderId/decline` | **Required** + Bearer **ADMIN/MANAGER/EMPLOYEE** (branch scope) |
| AdminOrders | `POST` | `/api/admin/orders/:orderId/cancellation-request/approve` | **Required** + Bearer **ADMIN/MANAGER** (branch scope) |
| AdminOrders | `POST` | `/api/admin/orders/:orderId/cancellation-request/reject` | **Required** + Bearer **ADMIN/MANAGER** (branch scope) |

**Admin order delete (`DELETE /api/admin/orders/:orderId`):** Organization **ADMIN** only (middleware + service). Runs in one DB transaction: row-lock order, reverse loyalty transactions for `sourceOrderId` (wallet adjusted; **409** if balance would go negative), reverse cup-reward transactions and earned grants (**409** if a grant from this order was redeemed elsewhere), clear `cupRewardGrantId`, then hard-delete the order (cascades items, status events, idempotency key, cancellation request). Does **not** emit Socket.IO or FCM. **Limitation:** removes the order from historical branch sales reports; no soft-delete / audit trail row; does not call an external payment refund API (payment is `paymentStatus` on the order record).

See **§26** for staff management behavior, RBAC, and status semantics. See **§29–§31** for orders/stock.

### 8.1 `GET /api/health`

| Item | Detail |
|------|--------|
| **Purpose** | Liveness — API process is running |
| **Authentication** | None |
| **Success** | `200` — `{ "message": "Server is running" }` |
| **Database** | None |
| **Implementation** | `src/routes/health.route.ts`, `src/controller/health.controller.ts` |

### 8.2 `POST /api/auth/customer/otp/request` (AUTH-3a)

See section 8.5 in prior doc / section 18.4 and 18.10 for full spec. **Status:** IMPLEMENTED.

### 8.3 `POST /api/auth/customer/otp/verify` (AUTH-3b)

See section 18.5 and 18.14. **Status:** IMPLEMENTED.

| Method | Path | Status |
|--------|------|--------|
| `POST` | `/api/auth/token/refresh` | **IMPLEMENTED** (§19) |
| `POST` | `/api/auth/logout` | **IMPLEMENTED** (§20) |
| `GET` | `/api/auth/me` | **IMPLEMENTED** (§20) |

### 8.4 OpenAPI / Swagger UI

- **Master inventory:** `src/swagger/source/openapi.master.json` (OpenAPI **v1.15.0** — all implemented paths).
- **Two Swagger surfaces** (see **§27**): Customer and ERP — selectable at **`http://localhost:3001/api-docs`** via **Select a definition**.
- **Spec URLs:** `/api-docs/customer.json`, `/api-docs/erp.json` (legacy `/api-docs.json` = Customer).
- **Flutter codegen:** repo-root **`swagger.json`** — generated **Customer** contract (`npm run openapi:sync`).
- Any route change **must** update the master spec + `surfacePathRegistry.ts`, then run **`npm run openapi:sync`**.

### 8.5 Customer auth — OTP request details (AUTH-3a **IMPLEMENTED**)

| Method | Path | Auth | Tenant |
|--------|------|------|--------|
| `POST` | `/api/auth/customer/otp/request` | None | **Required** (`req.tenant.organizationPrisma`) |

**Request:** `{ "phone": "+966501234567" }` — normalized to E.164.

**Success `200`:** `{ "success": true, "message": "...", "data": { "challengeId", "expiresIn", "retryAfter" } }`

**Implementation:** `src/auth/customer/requestOtp.service.ts`, `src/routes/auth.route.ts`.


---

## 9. Development strategy

1. **Module by module** � e.g. auth hardening ? branches ? catalog ? orders ? payments ? loyalty.
2. **API by API** � design schema and contract first where possible; implement route + controller + service + swagger together.
3. **Database changes reviewed before implementation** � agree tables/relationships; then Prisma schema + named migration.
4. **Migrations only for schema changes** � never casually edit applied migration SQL.
5. **Update this document** with every implementation or architectural change (see �11).
6. **Align with approved multi-DB architecture** � early Dan Cafe work may use a single DB that becomes the first **organization** database; platform DB introduced when super-admin and provisioning are implemented.
7. **Flutter contract** � keep `swagger.json` complete for codegen.

---

## 10. Future documentation sections

The following sections are **placeholders**. Expand each into full subsections (schema, endpoints, rules, env vars) as work lands.

| Section | Will document |
|---------|----------------|
| **Platform Database** | See [�12.1](#121-platform-database) (design V1) |
| **Organization Database** | See [�12.2](#122-organization-database) (design V1) |
| **Database Relationships** | See [�12.3](#123-entity-relationships-mermaid) |
| **Authentication** | **Designed (AUTH-1 �17):** users/roles/OTP/refresh; **implement** JWT middleware + OTP + staff login in AUTH-2+; platform super admin separate |
| **Organizations** | CRUD (platform), settings, branding hooks |
| **Branches** | Locations, hours, geo, operational status |
| **Products / Menu** | Catalog, categories, modifiers, branch availability |
| **Orders** | Cart, checkout, pickup slot, status machine, branch assignment |
| **Payments** | Providers, intents, reconciliation |
| **Loyalty** | Points, tiers, campaigns |
| **Cup Rewards** | Stamp/card mechanics if distinct from loyalty |
| **Notifications** | Push, SMS, email, templates |
| **ERP** | Inventory, staff, payroll modules (feature-flagged) |
| **Security** | Rate limits, secrets, audit logging, PII |
| **Environment Variables** | Full reference table per environment |
| **Deployment** | Docker, CI/CD, migration rollout per org DB |
| **API Error Standards** | Unified error codes and shapes |
| **Database Relationships** | Expanded as modules ship beyond �12.3 core ER |
| **Architecture Decision Log** | ADR entries (date, decision, consequences) |
| **Change Log** | Chronological doc/code milestone notes |

### Architecture Decision Log (seed entries)

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026 (pre-V1) | Database-per-organization multi-tenancy + platform DB | Isolation for SaaS; same codebase |
| 2026 (pre-V1) | Single-branch fulfillment for pickup V1 | Operational simplicity |
| 2026 (pre-V1) | Branch-level product availability | Clear stock per location |
| 2026-10-04 | Master doc at `docs/TECHNICAL_DOCUMENTATION.md` | Onboarding and continuity |
| 2026-10-04 | DB V1: database-per-org + platform control plane | Review before Prisma/migrations |
| 2026-10-04 | Single `users` identity table (no separate Customer/Staff person tables) | One identity model per org |
| 2026-10-04 | Money as integer minor units + `currency_code` on **financial snapshots** (orders/payments) | Avoid floating-point errors on money movement |
| 2026-10-13 | **Catalog** uses `products.price` `DECIMAL(10,2)`; **orders** snapshot to integer minor units at create | Matches MENU-1 implementation; ADR §12.4.5 scoped to order/payment tables |
| 2026-10-13 | VAT-inclusive menu prices; **no** separate VAT calculation on Orders V1 | Client confirmed simplicity |
| 2026-10-13 | Production payment always in-app; **provider deferred**; dev auto-`PAID` via isolated settlement port | Unblocks workflow testing without fake gateway |
| 2026-10-13 | Branch **10-minute** accept/decline window; separate `BranchAcceptanceStatus` | Do not overload `PaymentStatus` |
| 2026-10-13 | Customer cancel **3 minutes** direct; after → `order_cancellation_requests` approval flow | Client confirmed |
| 2026-10-13 | Stock V1 direction: **branch numeric quantity** (Option B) before production payment | Prevents overselling; full inventory (Option C) deferred |
| 2026-10-04 | Subscriptions table deferred | Not required for Dan Cafe V1 |
| 2026-10-04 | **Approved:** `users` + `roles` + `user_roles` (no single `role` column on `users`) | Simple RBAC V1; no permission engine yet |
| 2026-10-04 | **Approved:** Customer auth � phone primary, OTP; email optional | Matches mobile-first Dan Cafe app |
| 2026-10-04 | **Approved:** Staff/org admin may use different auth method (e.g. email + password) | Separate from customer OTP flow |
| 2026-10-04 | **Approved:** `branch_products` � missing row = not offered; row + `is_available=false` = explicitly disabled | Clear branch menu semantics |
| 2026-10-04 | **Approved:** Org DB naming `org_<organization_slug>` (e.g. `org_dan_cafe`) | Consistent provisioning |
| 2026-10-04 | **Approved:** Platform vs organization auth are separate security boundaries | Separate JWT issuer/secrets/config |
| 2026-10-04 | **Approved:** `day_of_week` 0=Sunday � 6=Saturday | Single convention for branch hours |
| 2026-10-04 | **Approved:** Bilingual `*_ar` / `*_en` on customer-facing entities only where needed | branches, categories, products |
| 2026-10-04 | **Approved:** Production org DB credentials via secret references, not casual plaintext | Local dev may use env-based config |
| 2026-10-04 | Dual Prisma projects + separate generated clients | Step 1 foundation; no tenant runtime yet |
| 2026-10-04 | Organization `init_user` migration moved, not rewritten | Preserves Dan Cafe DB migration history |
| 2026-10-04 | Local platform DB `dan_cafe_platform` created + init_platform applied | Step 2A; org DB untouched |
| 2026-10-04 | Prisma config paths use `process.cwd()`-absolute schema/migration paths | Clearer multi-project layout |
| 2026-10-04 | Platform `migrate deploy` no-op on empty DB (Prisma 7.10) | **Open issue** �14 � use `db execute` + baseline until fixed |
| 2026-10-04 | Platform seed: Dan Cafe org via `upsert` on `slug` | Step 2B; idempotent; no `organization_database_configs` yet |
| 2026-10-04 | ~~**Recommended (2C):** `X-Organization-Slug` as production tenant transport~~ | **SUPERSEDED** �15.12 |
| 2026-10-06 | **Implemented (BRANCH-1):** Branch tables + customer branch list/detail APIs |
| 2026-10-06 | **Implemented (AUTH-5):** JWT middleware + /me + session logout |
| 2026-10-06 | **Implemented (AUTH-4):** Refresh token rotation endpoint + family reuse revocation |
| 2026-10-05 | **Retired legacy customer APIs:** `/api/user/create-account`, `/api/user/login`, `/api/user/get-user`; health → `/api/health`; migration drops `"User"` table |
| 2026-10-05 | **Implemented (AUTH-3b):** Customer OTP verify + org JWT + refresh session row |
| 2026-10-04 | **AUTH-3b (doc):** OTP verify + token/session design; unified login/register on verify |
| 2026-10-04 | **Implemented (AUTH-3a):** Customer OTP request API + SmsProvider abstraction |
| 2026-10-04 | **AUTH-3 (doc):** Unified phone OTP; API #1 spec �18; devOtp dev-only; purpose LOGIN |
| 2026-10-04 | **Implemented (AUTH-2):** Org auth tables + role seed; legacy `"User"` kept |
| 2026-10-04 | **AUTH-1 (doc):** Final org auth schema � users, roles, OTP hash, refresh rotation, staff_branch_assignments |
| 2026-10-04 | **Implemented (2F):** Tenant resolver middleware + registry; legacy `/api/user` unchanged |
| 2026-10-04 | **Approved / implemented (2E):** Platform **`organization_domains`** + dev API hostname seed | �12.1, �15.2; prod hostname TBD |
| 2026-10-04 | **Recommended (2C rev):** Production **API hostname** ? `organization_domains` | Approved; **table migrated Step 2E**; resolver middleware implemented Step 2F |
| 2026-10-04 | **Recommended (2C):** Dev-only `X-Organization-Slug: dan-cafe` | Pending approval �15.3 |
| 2026-10-04 | **Recommended (2C):** Org JWT must match domain-resolved tenant | Pending approval �15.4 |
| 2026-10-04 | **Recommended (2C):** Local slug ? `ORGANIZATION_DATABASE_URL` for `dan-cafe` | Pending approval �15.6 |
| 2026-10-04 | **Recommended (2C):** `OrganizationPrismaRegistry` per `organizationId` | Pending approval �15.7 |

### Change Log

| Date | Version | Summary |
|------|---------|---------|
| 2026-10-04 | 1.0.0 | Initial master documentation from repository inspection |
| 2026-10-04 | 1.1.0 | Database Design V1 (platform + organization schemas, ER diagrams, decisions, transition plan) |
| 2026-10-04 | 1.2.0 | Record client/dev approved Database Design V1 decisions (roles, auth, branch_products, naming, JWT boundaries, i18n fields, secrets) |
| 2026-10-04 | 1.3.0 | Dual Prisma foundation: platform + organization projects, clients, scripts, Docker/Compose env, docs �5��7 |
| 2026-10-04 | 1.3.1 | Step 2A: local `dan_cafe_platform` created, platform migration applied/verified, env URLs, �7.4��7.6 |
| 2026-10-04 | 1.3.2 | Step 2B: platform seed, Dan Cafe organization, �13.4, �14 open issues |
| 2026-10-04 | 1.4.0 | Step 2C: tenant resolution design (�15), request flow, security, local/prod DB resolution |
| 2026-10-04 | 1.4.1 | Domain-based production tenant resolution; proposed `organization_domains`; supersede prod header-primary model |
| 2026-10-14 | 1.29.0 | Orders Phase B: accept/decline, lazy timeout, direct cancel, cancellation requests + review, stock restore once, OpenAPI v1.16.0 |
| 2026-10-14 | 1.28.0 | Branch product stock V1: `branch_product_stock`, ERP stock APIs, order consume/decrement, customer menu `isInStock`, OpenAPI v1.15.0 |
| 2026-10-14 | 1.27.0 | ORDERS V1 Phase A implemented: Prisma orders schema, customer create/list/detail, ERP list/detail, dev auto-PAID, idempotency, pickup validation, OpenAPI v1.14.0, tests |
| 2026-10-13 | 1.26.0 | §29 ORDERS V1 finalized: VAT-inclusive totals only, dev auto-PAID, branch acceptance, cancellation requests, stock analysis, phases; §12 catalog pricing aligned with Prisma |
| 2026-10-12 | 1.25.0 | §29 ORDERS V1 initial approved design (not implemented) |
| 2026-10-06 | 1.24.0 | BRANCH-3: optional `latitude`/`longitude` on GET /api/branches; Haversine `distanceKm`; nearest-first; **no coordinate persistence** |
| 2026-10-06 | 1.23.0 | Multi-surface Swagger UI (Customer / ERP); master `openapi.master.json`; `swagger.json` = generated Customer spec; **no API/DB changes** |
| 2026-10-06 | 1.22.0 | Admin staff management: `/api/admin/staff*` (ADMIN-only); MANAGER/EMPLOYEE create + branch assignments; Swagger v1.11.0; **no DB migration** |
| 2026-10-06 | 1.21.1 | Final cleanup: removed duplicate controller parsing where Joi runs; staff login Joi; `sendControllerError` adoption; **no API/DB behavior change** |
| 2026-10-06 | 1.21.0 | Architecture refactor: `controller/`, `modules/`, `schema/`, `middleware/`, `routes/{admin,customer}`; Joi HTTP validation; docs + Cursor rule updated; **no API URL or DB migration changes** |
| 2026-10-06 | 1.20.0 | MENU-2: branch_products, admin branch offering APIs, GET /branches/:id/menu |
| 2026-10-06 | 1.19.0 | MENU-1: categories + products master menu, admin CRUD, Decimal prices |
| 2026-10-06 | 1.18.0 | BRANCH-2: GET/POST/PUT/PATCH admin branch APIs, role/branch authorization |
| 2026-10-06 | 1.17.0 | AUTH-6: staff login, staff/me, staff_branch_assignments, branch auth helpers, admin bootstrap seed |
| 2026-10-06 | 1.16.0 | BRANCH-1: branches + customer read APIs |
| 2026-10-06 | 1.15.0 | AUTH-5: org JWT middleware, GET /me, POST /logout |
| 2026-10-06 | 1.14.0 | AUTH-4: POST /api/auth/token/refresh + rotation + reuse detection + Flutter contract |
| 2026-10-05 | 1.13.0 | Retired legacy /api/user/*; GET /api/health; drop LegacyUser table; swagger v1.3.0 |
| 2026-10-05 | 1.12.0 | AUTH-3b: POST /api/auth/customer/otp/verify implemented + swagger + tests |
| 2026-10-04 | 1.11.0 | AUTH-3b: API #2 OTP verify design, JWT/refresh plan, tests (�18.5�18.12) |
| 2026-10-04 | 1.10.0 | AUTH-3a: POST /api/auth/customer/otp/request implemented + tests |
| 2026-10-04 | 1.9.0 | AUTH-3: unified customer OTP flow; API #1 detailed design; devOtp rules; API #2 planned |
| 2026-10-04 | 1.8.0 | AUTH-2: org auth Prisma models, migration, role seed, LegacyUser rename |
| 2026-10-04 | 1.7.0 | AUTH-1: detailed org auth tables, flows, planned endpoints, legacy User transition (�17) |
| 2026-10-04 | 1.6.0 | Step 2F: tenant middleware, platform client, org Prisma registry, tests, shutdown |
| 2026-10-04 | 1.5.0 | Step 2E: `organization_domains` migration + seed (`api.dan-cafe.local` dev); �7, �12.1, �13.4, �15.2 |

---

## 11. Documentation maintenance rule

Whenever the team implements or changes **any** of the following, **update this file in the same task/PR**:

- API endpoint (method, path, auth, body, response)
- Database table, column, index, or constraint
- Prisma model or migration
- Business or authentication rule
- Environment variable
- Architecture or tenancy decision
- New module or significant folder layout change
- Important Docker or deployment behavior

Minimum updates:

1. **�8 Current APIs** � add or revise endpoint tables; note limitations honestly.
2. **�7 Current database state** � models and migration list.
3. **�10** � move content from placeholder to full section when a module ships.
4. **Change Log** � one line per meaningful doc update.
5. **�12 Database design** � when schema changes are approved or implemented, keep �12 aligned with reality.

### Definition of Done

**No API, database change, migration, business rule, security change, environment variable, or architecture change is considered complete until this technical documentation is updated.**

---

## 12. Database design V1

> **Design status:** Approved (v1.2.0).  
> **Prisma Step 1:** Dual projects + platform `init_platform` migration in repo; organization `User` only; **`init_user` migration moved** (history preserved). Platform DB migrate not run automatically in this step on developer machines.  
> **Not yet:** runtime tenant client cache, platform client in app code, org business tables beyond `User`.  
> **First modules to implement after foundation (detailed below):** **users, roles, auth (OTP + staff)**, **branches**, **products / menu**.  
> **Subscriptions:** intentionally omitted from V1 platform schema (not required to ship Dan Cafe V1).

### Approved design decisions (summary)

| # | Decision |
|---|----------|
| 1 | One **identity** table per org: `users` (not separate Customer/Staff person tables). |
| 2 | Authorization via **`roles` + `user_roles`** � **do not** use a single `role` column on `users`. Keep V1 permissions simple (no fine-grained permission engine). |
| 3 | **Customers:** `phone_e164` primary login identifier, **OTP** authentication, **email optional**. **Staff/org admin:** may use a **different** auth method (e.g. email + password). |
| 4 | **`branch_products`:** row = product offered/configured at branch; **no row** = not offered/not available; existing row with **`is_available = false`** = explicitly disabled (e.g. temporarily out of stock). |
| 5 | Organization database name: **`org_<organization_slug>`** (slug uses underscore form in DB name, e.g. org slug `dan-cafe` ? database `org_dan_cafe`). |
| 6 | **Platform authentication** and **organization authentication** are separate **security boundaries** (separate JWT issuer/secrets/configuration). |
| 7 | **`day_of_week`:** `0` = Sunday through `6` = Saturday. |
| 8 | **Bilingual fields** where customer-facing copy needs translation: `name_ar`, `name_en` (and descriptions where needed). Do not duplicate bilingual columns on entities that do not need translation. |
| 9 | **Production** org DB credentials: **secret-reference / secure configuration** � not casual plaintext in the platform DB. **Local development** may use environment-based connection config. |

### 12.1 Platform database

Physical database: **`dan_cafe_platform`** (recommended name; see [�12.4.8](#128-organization-database-naming)).  
Contains **no** customer orders, branch menus, or org business rows � only tenancy metadata and super-admin identities.

---

#### Table: `organizations`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Registry of each tenant (brand/company). Links human-facing identity to an isolated organization database and lifecycle status. Dan Cafe is the first row. |

**Proposed fields**

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | Stable tenant identifier; referenced in JWT/app config after resolution |
| `slug` | `VARCHAR(64)` | | Yes | No | URL-safe code, e.g. `dan-cafe`; used for routing/branding |
| `legal_name` | `VARCHAR(255)` | | | No | Registered company name |
| `display_name` | `VARCHAR(255)` | | | No | Shown in apps/admin |
| `default_locale` | `VARCHAR(10)` | | | No | e.g. `ar-SA`, `en-SA` |
| `default_timezone` | `VARCHAR(64)` | | | No | IANA, e.g. `Asia/Riyadh` |
| `default_currency_code` | `CHAR(3)` | | | No | ISO 4217, e.g. `SAR` |
| `status` | `VARCHAR(32)` | | | No | See [�12.4.4](#1244-status-fields): `ACTIVE`, `SUSPENDED`, `PROVISIONING`, `DEACTIVATED` |
| `contact_email` | `VARCHAR(255)` | | | Yes | Primary org contact for platform ops |
| `logo_url` | `TEXT` | | | Yes | Optional CDN URL |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |
| `deleted_at` | `TIMESTAMPTZ` | | | Yes | Soft delete; org not usable when set |

**Relationships**

- One `organizations` ? one `organization_database_configs` (1:1, required when `status = ACTIVE`).
- One `organizations` ? many `organization_features` (1:N).
- Referenced logically by organization DB (no FK across databases).

**Important indexes**

- Unique on `slug`.
- Index on `status` (super-admin lists/filter).
- Partial index `WHERE deleted_at IS NULL` on `slug` if soft-deleted slugs must remain reserved.

**Security considerations**

- No end-customer PII in this table beyond optional contact email.
- `slug` is not secret but must be validated on input to prevent injection in logs/URLs.
- Status changes (`SUSPENDED`, `DEACTIVATED`) must block tenant resolution immediately in API middleware.

---

#### Table: `organization_features`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Module/feature toggles per organization (loyalty, cup rewards, delivery, ERP modules). Same codebase; Super Admin enables what each org may use. |

**Proposed fields**

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `organization_id` | `UUID` | | | No | FK ? `organizations.id` |
| `feature_key` | `VARCHAR(64)` | | | No | Stable key, e.g. `LOYALTY`, `CUP_REWARDS`, `DELIVERY`, `ERP_INVENTORY`, `BRANCH_PORTAL` |
| `is_enabled` | `BOOLEAN` | | | No | Default `false` |
| `config_json` | `JSONB` | | | Yes | Optional module-specific settings (limits, provider ids) � validate in application layer |
| `enabled_at` | `TIMESTAMPTZ` | | | Yes | Audit when turned on |
| `enabled_by_platform_admin_id` | `UUID` | | | Yes | FK ? `platform_admins.id` |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

**Unique constraints**

- `(organization_id, feature_key)` � one row per feature per org.

**Relationships**

- Many `organization_features` ? one `organizations`.
- Optional FK to `platform_admins` for who enabled the feature.

**Important indexes**

- Unique composite `(organization_id, feature_key)`.
- Index on `(organization_id, is_enabled)` for fast �enabled modules� load at tenant resolution.

**Security considerations**

- `config_json` must not store raw secrets; use secret references/env/vault for API keys.
- API must check feature flags before exposing module routes (defense in depth alongside org DB data).

---

#### Table: `organization_domains` (implemented Step 2E)

| Aspect | Detail |
|--------|--------|
| **Purpose** | Map API/admin/branch **hostnames** to `organizations` for production tenant resolution (target e.g. `api.dancafe.com` ? Dan Cafe; **real production hostname TBD**). |
| **Prisma model** | `OrganizationDomain` |
| **Enums** | `OrganizationDomainPurpose`: `API`, `ADMIN`, `BRANCH`; `OrganizationDomainStatus`: `ACTIVE`, `DISABLED` |

**Fields**

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `organization_id` | `UUID` | | | No | FK ? `organizations.id` ON DELETE CASCADE |
| `hostname` | `VARCHAR(255)` | | Yes (global) | No | Lowercase normalized at insert (app rule); dev seed: `api.dan-cafe.local` |
| `is_primary` | `BOOLEAN` | | | No | Default `false` |
| `purpose` | enum | | | No | `API`, `ADMIN`, `BRANCH` |
| `status` | enum | | | No | Default `DISABLED`; only `ACTIVE` resolves (future middleware) |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

**Constraints & indexes**

- **Unique** on `hostname`.
- **Partial unique** index: one `is_primary = true` per `(organization_id, purpose)`.
- Index on `organization_id`.
- Index on `(hostname, status)` for resolver lookup.

**Relationships**

- Many `organization_domains` ? one `organizations`.

**Seeded (local, Step 2E):** one row � Dan Cafe API, `api.dan-cafe.local` (dev placeholder). No `ADMIN` or `BRANCH` domains yet.

---

#### Table: `organization_database_configs`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Connection metadata for the organization�s dedicated PostgreSQL database. Used by the backend to open an org-scoped Prisma pool after resolving `organization_id`. |

**Proposed fields**

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `organization_id` | `UUID` | | Yes | No | FK ? `organizations.id` (1:1) |
| `database_name` | `VARCHAR(128)` | | | No | **`org_<organization_slug>`** e.g. `org_dan_cafe` (slug `dan-cafe` ? underscore form in DB name) |
| `host` | `VARCHAR(255)` | | | No | Hostname or socket path |
| `port` | `INTEGER` | | | No | Default `5432` |
| `username` | `VARCHAR(128)` | | | No | DB role for app (least privilege) |
| `password_secret_ref` | `VARCHAR(255)` | | | No | **Not** plaintext password � vault/secret manager key or env suffix |
| `ssl_mode` | `VARCHAR(32)` | | | No | e.g. `require`, `verify-full` |
| `schema_version` | `VARCHAR(64)` | | | Yes | Last applied org migration version/id (for rollout tracking) |
| `pool_max_connections` | `INTEGER` | | | Yes | Optional cap per org |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

**Production credential model (approved)**

- Store **`password_secret_ref`** pointing to a **secret manager / vault** � not the password itself.
- Application resolves the ref at runtime and builds the connection string in memory.
- Avoid casual plaintext username/password columns in production platform DB rows.

**Local development (approved)**

- May use **environment-based** configuration (e.g. `DATABASE_URL` / Docker Compose) without vault refs.
- Platform seed for Dan Cafe may point at local **`org_dan_cafe`** using dev-only env vars.

**Relationships**

- One `organization_database_configs` ? one `organizations`.

**Important indexes**

- Unique on `organization_id`.
- Index on `database_name` (ops tooling).

**Security considerations**

- **Never** store production org DB passwords as casual plaintext in this table.
- Restrict platform DB access to platform services and break-glass ops roles only.
- Org DB credentials should be scoped to that database only (no superuser).
- Rotate credentials without renaming `database_name`; update secret ref and reconnect pools.
- Audit access to secret resolution paths.

---

#### Table: `platform_admins`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Identities for **Platform Super Admin** (manage organizations, features, provisioning). Separate from organization `users` (customers/staff live in org DBs). |

**Proposed fields**

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `email` | `VARCHAR(255)` | | Yes | No | Login identifier |
| `password_hash` | `VARCHAR(255)` | | | No | bcrypt (same cost as org users) |
| `full_name` | `VARCHAR(255)` | | | No | |
| `status` | `VARCHAR(32)` | | | No | `ACTIVE`, `DISABLED` |
| `last_login_at` | `TIMESTAMPTZ` | | | Yes | |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |
| `deleted_at` | `TIMESTAMPTZ` | | | Yes | Soft delete |

**Relationships**

- Referenced by `organization_features.enabled_by_platform_admin_id`.
- No FK to organization DB tables.

**Important indexes**

- Unique on `email`.
- Index on `status`.

**Security considerations**

- Strong password policy + optional MFA (future) for platform admins only.
- Platform admin JWT/session must **never** be accepted against organization customer routes without explicit impersonation audit (future).
- **Approved:** Platform auth uses its **own JWT issuer, secret(s), and configuration** � separate from organization JWTs (see [�12.4.12](#12412-authentication-security-boundaries)).

---

### 12.2 Organization database

Physical database: one per organization, named **`org_<organization_slug>`** (approved). Dan Cafe example: **`org_dan_cafe`**. Current Docker dev database **`dan_cafe`** is transitional � see [�12.5](#125-transition-from-current-database).

All tables below live **only** in the organization database. Isolation is by database; repeating `organization_id` on every org row is **not** required for V1.

#### First modules � detailed schema

---

##### Module: Authentication / Users

> **AUTH-1 (v1.7.0):** Canonical detailed design in [�17](#17-module-1--authentication--users-auth-1). Summary tables below remain for �12 navigation; �17 wins on conflict.

###### Table: `users`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Single **identity** table for this organization: customers, branch staff, and org admins. **Do not** use a single `role` column � assign roles via **`roles`** + **`user_roles`**. |

**Why not separate `customers` / `staff` tables (V1)?**

- One person record per human; roles can change or combine.
- Staff branch scope uses `staff_branch_assignments` when the branch portal ships.

**Authentication model (approved)**

| Audience | Primary identifier | Auth method (V1 plan) |
|----------|-------------------|------------------------|
| **Customer** | **`phone_e164`** | **OTP** |
| **Customer** | `email` | **Optional** � not required for login |
| **Branch staff / org admin** | Typically **`email`** | **Different** from customers � e.g. **email + password** |

- Customers: **`password_hash` usually null**; verified phone + OTP.
- Staff/admin: **`password_hash`** when using password login.

**Proposed fields**

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `phone_e164` | `VARCHAR(20)` | | Yes | Yes | **Primary customer login id** (E.164) |
| `email` | `VARCHAR(255)` | | Yes | Yes | **Optional** for customers; often required for staff/admin |
| `password_hash` | `VARCHAR(255)` | | | Yes | Staff/admin password auth; null for OTP-only customers |
| `full_name` | `VARCHAR(255)` | | | Yes | Legacy API `username` may map here during migration |
| `status` | `VARCHAR(32)` | | | No | `ACTIVE`, `PENDING_VERIFICATION`, `DISABLED` |
| `phone_verified_at` | `TIMESTAMPTZ` | | | Yes | After successful OTP |
| `email_verified_at` | `TIMESTAMPTZ` | | | Yes | |
| `last_login_at` | `TIMESTAMPTZ` | | | Yes | |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |
| `deleted_at` | `TIMESTAMPTZ` | | | Yes | Soft delete |

**Constraints (application V1)**

- Customer access: require **`phone_e164`** + verification via OTP before full access.
- Staff/admin with password auth: require **`email`** + **`password_hash`**.

**Relationships**

- Many `users` ? many `roles` via **`user_roles`**.
- One `users` ? many **`refresh_tokens`**, many **`otp_challenges`**.
- Future: `orders`, `staff_branch_assignments`, loyalty accounts.

**Important indexes**

- Unique partial: `phone_e164 WHERE deleted_at IS NULL`; same for `email WHERE deleted_at IS NULL`.
- Index on `status`.

**Security considerations**

- Never expose `password_hash`.
- Rate-limit OTP send/verify by `phone_e164` and IP.
- Enforce **role keys** from `user_roles` in middleware; org JWT from org auth config only ([�12.4.12](#12412-authentication-security-boundaries)).

---

###### Table: `roles`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Simple role catalog for V1. **No permission engine** � check role `key` in middleware only. |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `key` | `VARCHAR(64)` | | Yes | No | `CUSTOMER`, `EMPLOYEE`, `MANAGER`, `ADMIN` (see �17.4) |
| `name_en` | `VARCHAR(128)` | | | No | |
| `name_ar` | `VARCHAR(128)` | | | Yes | Optional admin UI |
| `description` | `TEXT` | | | Yes | |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

**Seed (V1):** `CUSTOMER`, `EMPLOYEE`, `MANAGER`, `ADMIN` � AUTH-1; supersedes `BRANCH_STAFF` / `ORG_ADMIN` naming pending approval (�17.14).

---

###### Table: `user_roles`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Assign roles to users. V1 usually one role per user; schema allows multiple without a permission matrix. |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `user_id` | `UUID` | | | No | FK ? `users.id` |
| `role_id` | `UUID` | | | No | FK ? `roles.id` |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `assigned_by_user_id` | `UUID` | | | Yes | FK ? `users.id`; null for self-serve customer registration |

**Unique:** `(user_id, role_id)`.

---

###### Table: `otp_challenges`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Customer **phone OTP** requests and verification (V1). Store **hashed** codes only. |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `phone_e164` | `VARCHAR(20)` | | | No | |
| `code_hash` | `VARCHAR(255)` | | | No | Never store plaintext OTP |
| `expires_at` | `TIMESTAMPTZ` | | | No | |
| `verified_at` | `TIMESTAMPTZ` | | | Yes | |
| `attempt_count` | `SMALLINT` | | | No | Default `0` |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `ip_address` | `INET` | | | Yes | |

**Indexes:** `(phone_e164, created_at DESC)`, `expires_at`.

---

###### Table: `refresh_tokens`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Session rotation for auth hardening (recommended in first auth slice). |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `user_id` | `UUID` | | | No | FK ? `users.id` |
| `token_hash` | `VARCHAR(255)` | | Yes | No | Hash of refresh token |
| `expires_at` | `TIMESTAMPTZ` | | | No | |
| `revoked_at` | `TIMESTAMPTZ` | | | Yes | |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `user_agent` | `TEXT` | | | Yes | |
| `ip_address` | `INET` | | | Yes | |

**Indexes:** `user_id`, `expires_at`, unique `token_hash`.

---

##### Module: Branches

###### Table: `branches`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Physical cafe locations (pickup, branch portal). Matches Flutter packaged branch data (name, address, phone, geo, map URL). |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `code` | `VARCHAR(32)` | | Yes | No | Stable code; map from legacy `branch-2` in seed |
| `name_ar` | `VARCHAR(255)` | | | No | |
| `name_en` | `VARCHAR(255)` | | | Yes | |
| `address_line` | `TEXT` | | | No | |
| `city` | `VARCHAR(128)` | | | Yes | |
| `phone_display` | `VARCHAR(32)` | | | Yes | |
| `phone_e164` | `VARCHAR(20)` | | | Yes | |
| `latitude` | `DECIMAL(10,7)` | | | No | |
| `longitude` | `DECIMAL(10,7)` | | | No | |
| `map_url` | `TEXT` | | | Yes | |
| `is_pickup_enabled` | `BOOLEAN` | | | No | Default `true` |
| `status` | `VARCHAR(32)` | | | No | `OPEN`, `TEMPORARILY_CLOSED`, `PERMANENTLY_CLOSED` |
| `sort_order` | `INTEGER` | | | No | Default `0` |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |
| `deleted_at` | `TIMESTAMPTZ` | | | Yes | |

**Relationships:** `branch_hours`, `branch_products`, future `orders`.

**Indexes:** unique `code`; index on `status`.

---

###### Table: `branch_hours`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Regular opening hours per branch (pickup slot validation later). |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `branch_id` | `UUID` | | | No | FK ? `branches.id` |
| `day_of_week` | `SMALLINT` | | | No | **Approved:** `0` = Sunday � `6` = Saturday |
| `open_time` | `TIME` | | | No | Branch local time |
| `close_time` | `TIME` | | | No | |
| `is_closed` | `BOOLEAN` | | | No | Default `false` |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

**Unique:** `(branch_id, day_of_week)`.

---

##### Module: Products / Menu

###### Table: `categories`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Menu sections. |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `slug` | `VARCHAR(64)` | | Yes | No | |
| `name_ar` | `VARCHAR(255)` | | | No | |
| `name_en` | `VARCHAR(255)` | | | Yes | |
| `description_ar` | `TEXT` | | | Yes | |
| `description_en` | `TEXT` | | | Yes | |
| `image_url` | `TEXT` | | | Yes | |
| `sort_order` | `INTEGER` | | | No | Default `0` |
| `is_active` | `BOOLEAN` | | | No | Default `true` |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |
| `deleted_at` | `TIMESTAMPTZ` | | | Yes | |

---

###### Table: `products`

> **Label:** **CURRENT IMPLEMENTATION** (see `prisma/organization/schema.prisma` — MENU-1). Older V1 design drafts used integer `base_price_amount`; that was **not** migrated.

| Aspect | Detail |
|--------|--------|
| **Purpose** | Organization-wide catalog item. |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `category_id` | `UUID` | | | No | FK → `categories.id` |
| `code` | `VARCHAR(64)` | | Yes | No | Business code (implemented) |
| `name_ar` | `VARCHAR(255)` | | | No | |
| `name_en` | `VARCHAR(255)` | | | No | |
| `description_ar` | `TEXT` | | | Yes | |
| `description_en` | `TEXT` | | | Yes | |
| `image_url` | `VARCHAR(2048)` | | | Yes | |
| `price` | `DECIMAL(10,2)` | | | No | **VAT-inclusive** display price (SAR); API string via `formatMoneyValue` |
| `is_active` | `BOOLEAN` | | | No | Default `true` |
| `sort_order` | `INTEGER` | | | No | |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

**Orders V1 (APPROVED DESIGN — NOT IMPLEMENTED):** At order create, convert authoritative `products.price` → integer **minor-unit snapshot** on `order_items` / `orders` (§29.3). Customer never submits prices.

---

###### Table: `branch_products`

> **Label:** **CURRENT IMPLEMENTATION** (MENU-2). No branch price override column exists.

| Aspect | Detail |
|--------|--------|
| **Purpose** | Products **offered/configured** for a branch (join branch ↔ catalog product). |

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `branch_id` | `UUID` | | | No | FK → `branches.id` |
| `product_id` | `UUID` | | | No | FK → `products.id` |
| `is_available` | `BOOLEAN` | | | No | Default `true`; `false` = explicitly disabled / temporarily unavailable |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

**Unique:** `(branch_id, product_id)`.

**Indexes:** `(branch_id, is_available)`, `(product_id)`.

**Approved availability semantics**

| Condition | Meaning |
|-----------|---------|
| **No row** for `(branch_id, product_id)` | Product **not offered** / not available at that branch |
| **Row** + **`is_available = true`** | Offered and available (and `products.is_active`) |
| **Row** + **`is_available = false`** | Configured but **explicitly disabled** (e.g. temporary out of stock) |

**Menu query (V1):** For branch `B`, list products where `products.is_active` and exists `branch_products` with `branch_id = B` and `is_available = true`.

---

#### Other modules � names and purpose only

| Module | Tables | Purpose |
|--------|--------|---------|
| **Orders / Pickup** | `orders`, `order_items`, `order_item_modifiers`, `order_status_history`, `pickup_slots` | Single-branch orders and pickup scheduling |
| **Payments** | `payments`, `payment_attempts`, `refunds` | Payment provider linkage |
| **Loyalty** | `loyalty_accounts`, `loyalty_transactions`, `loyalty_tiers` | Points programs |
| **Cup Rewards** | `cup_reward_programs`, `cup_reward_cards`, `cup_reward_stamps`, `cup_reward_redemptions` | Stamp/card rewards |
| **Notifications** | `notification_templates`, `notification_outbox`, `device_tokens` | Push/SMS/email |
| **Audit** | `audit_logs` | Admin/staff action trail |
| **Auth (staff)** | `staff_branch_assignments` | Branch scope for users with `BRANCH_STAFF` role |
| **Future ERP** | `inventory_items`, `stock_movements`, `suppliers`, `employees`, `shifts`, � | Feature-flagged ops |

---

### 12.3 Entity relationships (Mermaid)

#### Platform database

```mermaid
erDiagram
  organizations ||--o| organization_database_configs : has
  organizations ||--o{ organization_features : has
  platform_admins ||--o{ organization_features : enabled_by
  organizations {
    uuid id PK
    string slug UK
    string status
  }
  organization_database_configs {
    uuid id PK
    uuid organization_id FK UK
    string database_name
  }
  organization_features {
    uuid id PK
    uuid organization_id FK
    string feature_key
    boolean is_enabled
  }
  platform_admins {
    uuid id PK
    string email UK
    string status
  }
```

#### Organization database (first modules)

> **Auth detail:** see �17.2 ERD for `otp_challenges`, `refresh_tokens`, `staff_branch_assignments`.

```mermaid
erDiagram
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : assigned
  users ||--o{ refresh_tokens : has
  users ||--o{ otp_challenges : requests
  categories ||--o{ products : contains
  branches ||--o{ branch_hours : has
  branches ||--o{ branch_products : offers
  products ||--o{ branch_products : configured_at
  users {
    uuid id PK
    string phone_e164 UK
    string email UK
    string status
  }
  roles {
    uuid id PK
    string key UK
  }
  user_roles {
    uuid id PK
    uuid user_id FK
    uuid role_id FK
  }
  branches {
    uuid id PK
    string code UK
    string name_ar
    string name_en
  }
  categories {
    uuid id PK
    string slug UK
    string name_ar
    string name_en
  }
  products {
    uuid id PK
    uuid category_id FK
    decimal price
    string code UK
    string name_ar
    string name_en
  }
  branch_products {
    uuid id PK
    uuid branch_id FK
    uuid product_id FK
    boolean is_available
  }
```

---

### 12.4 Cross-cutting decisions

#### 12.4.1 UUID strategy

- **UUID v4** for primary keys.
- Public codes via `slug` / `code` columns, not sequential IDs in APIs.

#### 12.4.2 `created_at` / `updated_at` standard

- All business tables: `created_at`, `updated_at` as `TIMESTAMPTZ NOT NULL`.

#### 12.4.3 Soft delete vs hard delete

- Soft delete (`deleted_at`) for people, orgs, catalog, branches.
- Hard delete for expired tokens and processed outbox rows (future).

#### 12.4.4 Status fields

- `VARCHAR` + documented allowed values (Prisma string enums); avoid PostgreSQL ENUM type initially.

#### 12.4.5 Money storage

| Layer | Storage | Notes |
|-------|---------|--------|
| **Catalog (CURRENT IMPLEMENTATION)** | `products.price` **`DECIMAL(10,2)`** | VAT-inclusive display price; API returns **string** decimal (MENU-1) |
| **Orders / payments (APPROVED DESIGN — NOT IMPLEMENTED)** | Integer **minor units** + `currency_code` on order/payment snapshot tables | No floats on financial records; convert from catalog `Decimal` once at order create (§29.3) |

Do **not** assume the catalog uses integer minor units — only order/payment snapshots do.

#### 12.4.6 Phone number storage

- **`phone_e164`** (E.164) is the **primary customer login identifier** (approved).
- Optional **`phone_display`** on branches (and similar) for UI copy � not used for auth logic.

#### 12.4.7 Timestamps / timezone

- Store UTC (`TIMESTAMPTZ`); branch hours as local `TIME` with org timezone from platform `organizations.default_timezone`.

#### 12.4.8 Organization database naming

- **Approved pattern:** **`org_<organization_slug>`** where the slug is normalized for PostgreSQL database names (e.g. organization slug `dan-cafe` ? database **`org_dan_cafe`**).
- Platform database: **`dan_cafe_platform`** (or dedicated `platform` instance).

#### 12.4.9 Branch-specific product availability

- **`branch_products`** defines what is **offered** at a branch (approved semantics in [�12.2](#table-branch_products)).
- **Missing row** = not offered; **row + `is_available = false`** = explicitly disabled.

#### 12.4.10 Audit fields

- Timestamps everywhere; `audit_logs` + platform feature enablement fields for sensitive actions.

#### 12.4.11 Naming convention

- SQL: `snake_case` plural tables; Prisma `@@map` / `@map` as needed.

#### 12.4.12 Authentication security boundaries

- **Platform Super Admin** auth (`platform_admins`) and **organization** auth (`users` in org DB) are **separate security boundaries** (approved).
- Use **separate JWT configuration** at minimum:
  - **Issuer (`iss`)** � e.g. `dan-cafe-platform` vs `dan-cafe-org`
  - **Signing secret(s)** � `PLATFORM_JWT_SECRET` vs `ORG_JWT_SECRET` (names illustrative)
  - **Audience (`aud`)** � platform admin API vs org customer/branch/admin APIs
- Middleware must **reject** tokens from the wrong issuer/audience on each route group.
- Organization tokens carry **`organization_id`** (and user id + role keys from `user_roles`); platform tokens carry **`platform_admin_id`** only � no cross-use.

#### 12.4.13 Bilingual customer-facing fields

- **Approved:** use **`name_ar`** and **`name_en`** (and `description_ar` / `description_en` where needed) on **customer-facing** entities such as **branches**, **categories**, and **products**.
- **Do not** add bilingual duplicates where translation is not required (e.g. `users.email`, `roles.key`, internal codes, UUIDs, money fields).
- App picks display string from user locale with sensible fallback (e.g. `name_ar` then `name_en`).

#### 12.4.14 `day_of_week` convention

- **Approved:** **`0` = Sunday**, **`1` = Monday**, � **`6` = Saturday** in `branch_hours.day_of_week` and all scheduling logic.

#### 12.4.15 Organization database credentials (production vs local)

- **Production:** credentials resolved via **`password_secret_ref`** (or vault/KMS) � see `organization_database_configs`; no casual plaintext passwords in platform DB (approved).
- **Local development:** full connection details may live in **`.env` / Docker Compose** without vault; platform seed may reference dev DB name **`org_dan_cafe`**.

---

### 12.5 Transition from current database

**Current:** DB `dan_cafe`; Prisma `User` ? table `"User"`; migration `20261003200609_init_user`.

**Target:** Platform DB + org DB with `users` and �12.2 first-module tables.

**Planned steps:**

1. ~~Add platform Prisma schema/migrations~~ **Done (Step 1).** Remaining: create `dan_cafe_platform` DB, run platform migrate deploy, seed Dan Cafe row + `organization_database_configs` ? **`org_dan_cafe`**.
2. Forward migrations: `User` ? `users`; add **`roles`**, **`user_roles`**, **`otp_challenges`** (no single `role` column on `users`).
3. Map legacy email/password users to `users` + `CUSTOMER` in `user_roles`; plan Flutter **phone + OTP** (breaking change).
4. Keep `init_user` migration immutable; forward-only data migration.
5. Wire tenant resolution + org Prisma client.
6. **Organization JWT** (org issuer/secret) with `organization_id`, user id, role keys; **platform JWT** separate ([�12.4.12](#12412-authentication-security-boundaries)).

**Step 1 completed:** dual Prisma layout; platform tables in schema; org `init_user` relocated. **Step 2F completed:** tenant resolution + org client registry. **AUTH-2 (schema):** auth tables migrated + roles seeded (�17.15). **AUTH-3 (doc):** customer OTP API #1 designed (�18). **Code not implemented yet.** Legacy `"User"` table empty; forward migration plan in �17.9.

---

## 13. Dual Prisma implementation notes (Step 1)

### 13.1 Commands (repo root)

```bash
npm run prisma:generate
npm run prisma:validate   # requires ORGANIZATION_DATABASE_URL + PLATFORM_DATABASE_URL
npm run prisma:migrate:organization
npm run prisma:migrate:platform
```

### 13.2 Step 1 exclusions (historical)

- ~~Runtime tenant switching / org client cache~~ ? **implemented Step 2F** (�16)
- ~~Platform `PrismaClient` usage in `src/`~~ ? **`src/config/platformDb.ts` Step 2F**
- New business APIs; org tables beyond `User` (still deferred)

### 13.3 Local platform database bootstrap (Step 2A � completed)

1. Docker Postgres running (`dan_cafe_db` on host port `5433`).
2. `CREATE DATABASE dan_cafe_platform;` on that instance.
3. `.env`: `ORGANIZATION_DATABASE_URL`, `PLATFORM_DATABASE_URL`, `PLATFORM_DB` (see `.env.example`).
4. Apply platform SQL if needed: `npx prisma db execute --file prisma/platform/migrations/20261004203000_init_platform/migration.sql --config prisma/platform/prisma.config.ts` (see �7.6).
5. Confirm `_prisma_migrations` includes `20261004203000_init_platform`.

**Step 2B/2E completed:** Dan Cafe organization + API dev domain seeded � �13.4.

### 13.4 Platform seed � Dan Cafe organization + API domain (Step 2B / 2E)

- **Script:** `prisma/platform/seed.ts`
- **Command:** `npm run prisma:seed:platform` (`PLATFORM_DATABASE_URL` required)
- **Constants:** `DAN_CAFE_ORGANIZATION_SLUG` (`dan-cafe`); `DAN_CAFE_API_HOSTNAME_DEV` (`api.dan-cafe.local` � **not** a real public domain; production API hostname **TBD**)
- **Idempotency:** `Organization.upsert` on `slug`; `OrganizationDomain.upsert` on `hostname`; `update: {}` on both so re-runs do not duplicate or overwrite fields.
- **Seeded:** `organizations` (Dan Cafe); **`organization_domains`** (one **API** row: `api.dan-cafe.local`, `ACTIVE`, `is_primary = true`).
- **Not seeded:** `organization_database_configs` (no plaintext secrets; `password_secret_ref` resolution deferred to tenant-resolution step), `organization_features`, `platform_admins`, **ADMIN/BRANCH** domains.

---

## 14. Open technical issues

| ID | Status | Issue | Workaround |
|----|--------|-------|------------|
| **PLATFORM-MIGRATE-DEPLOY-001** | **OPEN** | Prisma 7.10.0 platform `migrate deploy` often lists migrations but does not apply SQL (Step 2A; still observed Step 2E). | `prisma db execute` + `migrate resolve` / manual `_prisma_migrations` row � �7.6 |
| **ORGANIZATION-MIGRATE-DEPLOY-001** | **OPEN** | Org `migrate deploy` listed AUTH-2 migration but did not apply SQL (AUTH-2). | `db execute` + manual `_prisma_migrations` row � �17.15 |
| **PLATFORM-DB-CONFIG-SEED-001** | **OPEN** | No `organization_database_configs` row seeded yet. | Recommended local mapping �15.4 until config rows + secret refs are implemented. |

---

## 15. Tenant / organization resolution (Step 2C)

> **Status:** **Architecture approved**; **platform data (Step 2E)** and **runtime resolver (Step 2F)** implemented � see �16.  
> **Purpose:** Bind each HTTP request to exactly one **platform organization** and one **organization PostgreSQL database**.  
> **Product model:** One **shared backend codebase**; each organization has its **own branded mobile app**, **own API domain**, and **own PostgreSQL database**.

**Examples (target production):**

| Organization | Mobile app | API domain | Organization DB |
|--------------|------------|------------|-----------------|
| Dan Cafe | Dan Cafe App (separate store listing) | `api.dancafe.com` | Dan Cafe DB |
| Future Brand B | Brand B App | `api.brandb.com` | Brand B DB |

**Already approved (earlier steps):** database-per-organization; `organizations.slug`; separate platform vs organization JWT boundaries (�12.4.12); no plaintext DB passwords in platform DB (production).

---

### 15.1 Production resolution (hostname)

**Primary production tenant identifier:** the **trusted HTTP hostname** of the organization API (e.g. `api.dancafe.com`), not a client-selected slug header.

**Recommended flow:**

1. Read **trusted hostname** from the request (see �15.8 � `Host` / reverse-proxy rules).
2. **Platform DB:** resolve hostname ? organization via **`organization_domains`** (�15.2).
3. Load **`organizations`** row; verify **`status = ACTIVE`** and **`deleted_at` is null**.
4. Resolve **organization database configuration** (�15.6).
5. Obtain **cached Organization `PrismaClient`** (�15.7).
6. **Authentication / authorization** (org JWT must match resolved org � �15.4).
7. **Controller / service** (org DB only via request context).

**Canonical internal keys after resolution:** `organizations.id` (UUID), `organizations.slug` (e.g. `dan-cafe`) � used in JWT, logs, and registry; **not** chosen by the customer in the mobile app UI.

**Excluded:** Platform Super Admin routes use **platform** hostname (or separate admin API host) and **platform DB only** � no organization tenant resolution.

---

### 15.2 `organization_domains`

> **Status:** **Implemented** (Step 2E data + Step 2F resolver reads this table in production hostname mode).

**Purpose:** Map API (and optionally admin/branch) hostnames to a platform `organizations` row.

**Table:** `organization_domains` (see �12.1 for full column list). Prisma enums: `OrganizationDomainPurpose` (`API`, `ADMIN`, `BRANCH`); `OrganizationDomainStatus` (`ACTIVE`, `DISABLED`).

**Constraints & indexes (as migrated):**

- **Unique** on `hostname` (global � one org per hostname).
- **Partial unique** index: one `is_primary = true` per `(organization_id, purpose)`.
- Index on `organization_id`.
- Index on `(hostname, status)` for resolver lookup.

**Seeded development hostname (Step 2E):**

| hostname | organization | purpose | status | is_primary |
|----------|--------------|---------|--------|------------|
| `api.dan-cafe.local` | Dan Cafe (`dan-cafe`) | `API` | `ACTIVE` | `true` |

**Production:** Target example `api.dancafe.com` (�15.1) � **not seeded**; real production API hostname **TBD** (DNS/proxy out of scope for Step 2E). No `ADMIN` or `BRANCH` domain rows yet.

### 15.3 Local development resolution

`localhost` / `127.0.0.1` cannot identify Dan Cafe vs Brand B in production style.

**Recommended local-only override:** accept header **`X-Organization-Slug: dan-cafe`** when `NODE_ENV=development` (or explicit `TENANT_RESOLVER_MODE=slug-header` flag).

| Environment | Tenant resolution |
|-------------|-------------------|
| **Production** | **Hostname only** (�15.1) � **do not** use `X-Organization-Slug` as primary |
| **Local development** | Hostname if mapped (optional `/etc/hosts`) **or** `X-Organization-Slug: dan-cafe` |

**Local DB mapping (unchanged recommendation):** slug `dan-cafe` ? `ORGANIZATION_DATABASE_URL` until `organization_database_configs` + secret refs exist (�15.6).

---

### 15.4 JWT and tenant binding

**Approved:** separate platform vs organization JWT issuers/secrets/audiences (�12.4.12).

**Required organization JWT claims (recommended):**

- `organizationId` (platform UUID)
- `organizationSlug` (e.g. `dan-cafe`)
- `sub` (org user id), plus role claims when RBAC exists

**Binding rule (production and local):**

1. Resolve organization from **domain** (prod) or **dev slug header** (local) **first**.
2. Validate org JWT (signature, expiry, issuer, audience).
3. **`organizationId` and `organizationSlug` in JWT must equal** the resolved organization.
4. A token issued for Organization A **must not** be usable against Organization B�s API domain � even if a client sends a stolen token to another host. Mismatch ? **401** (fail closed).

**Issuance:** When login/OTP completes, JWT is minted for the **already-resolved** organization (from the same request�s domain/dev slug). Clients do not pass `organizationId` in body to �pick� a tenant.

---

### 15.5 Request processing order

```mermaid
flowchart TD
  A[HTTP Request] --> B{Platform Super Admin route?}
  B -->|Yes| P[Platform DB + Platform JWT]
  B -->|No| C[Derive trusted hostname]
  C --> D{Development + X-Organization-Slug?}
  D -->|Yes allowed| E[Platform DB: Organization by slug]
  D -->|No| F[Platform DB: organization_domains by hostname]
  F --> E
  E --> G{ACTIVE and not deleted?}
  G -->|No| X[403/404 fail closed]
  G -->|Yes| H[Resolve org DB connection]
  H --> I[Cached Organization PrismaClient]
  I --> J[Request context]
  J --> K{Auth required?}
  K -->|Yes| L[Verify org JWT matches context]
  K -->|No| M[Public handler]
  L --> N[Authorization]
  M --> N
  N --> O[Controller / Service]
```

---

### 15.6 Database connection resolution

**Production (recommended):** `organization_database_configs` + `password_secret_ref` via vault/KMS; connection string in memory only.

**Local development (recommended):** slug `dan-cafe` (from dev resolver) ? `ORGANIZATION_DATABASE_URL`; unknown tenant ? **404**; no silent fallback to another org�s DB.

---

### 15.7 Organization Prisma client manager

**Do not** instantiate `PrismaClient` per request.

**Recommended:** singleton **`OrganizationPrismaRegistry`**, cache key = platform **`organizationId`**; lazy create; reuse; graceful shutdown disconnect. Reject unknown/inactive org **before** registry.

---

### 15.8 Security rules

- **Trusted hostname only in production:** configure Express/`trust proxy` explicitly; derive tenant from **allowlisted forward headers** only behind known load balancers; **never** trust arbitrary client-supplied `Host` / `X-Forwarded-Host` without proxy rules.
- **Hostname must exist** in Platform DB (`organization_domains`, `status = ACTIVE`) or resolution fails � **no default organization** in production.
- **Inactive / deleted organization** ? reject before org DB access.
- **JWT tenant must match** domain-resolved (or dev slug-resolved) tenant (�15.4).
- **Controllers/services** use **only** the organization `PrismaClient` from request context � no global default org client in production paths.
- **Platform Super Admin** routes: separate host or path prefix; platform JWT; no org tenant resolver.
- **Cross-tenant test:** integration tests must set hostname (or dev slug) explicitly per org.

---

### 15.9 Data placement

| Data | Platform DB | Org DB | Request context | Org JWT |
|------|-------------|--------|-----------------|---------|
| `organization_domains.hostname` | ? | | trusted host | ? |
| slug, status, features | ? | | ? | id + slug |
| DB config + secret ref | ? | | resolver | ? |
| users, menu, orders | | ? | org client | sub, roles |
| platform admins | ? | | | platform JWT only |

---

### 15.10 Client surfaces (mobile, ERP)

**Mobile (customer):**

- Dan Cafe customer Flutter app; tenant via production API hostname or `X-Organization-Slug` in development.
- OpenAPI contract: **`/api-docs/customer.json`** (root `swagger.json`).

**ERP (organization staff web):**

- React portal for **ADMIN**, **MANAGER**, and **EMPLOYEE**; RBAC from org DB roles.
- OpenAPI contract: **`/api-docs/erp.json`**.
- Production tenant resolution from API hostname; local dev uses `VITE_ORGANIZATION_SLUG`.

**Platform control plane:**

- `dan_cafe_platform` DB (`organizations`, `organization_domains`) supports tenant resolution only. There is **no** Platform Super Admin UI or API surface in scope for standalone Dan Cafe.

---

### 15.11 Future authentication APIs

- Login/OTP/register endpoints live on **org API hostname** (e.g. `api.dancafe.com`); resolver runs **before** auth handlers.
- Tokens issued only for the resolved org; refresh on same host (or same dev slug context).
- Legacy `/api/user/*` on localhost: dev slug header until apps use production-style base URLs locally via hosts file or gateway.

---

### 15.12 Superseded recommendations

| Prior recommendation (v1.4.0) | Status |
|--------------------------------|--------|
| **`X-Organization-Slug` as primary production tenant transport** for all clients | **SUPERSEDED** � production uses **API hostname** (�15.1) |
| Flutter sends slug header on every production call | **SUPERSEDED** � production uses **base URL domain**; slug header **local dev only** (�15.3) |

**Still recommended (unchanged):** org JWT includes `organizationId` + `organizationSlug`; `OrganizationPrismaRegistry`; local slug ? `ORGANIZATION_DATABASE_URL` for `dan-cafe`; platform vs org JWT separation.

### Step 2C � recommendations pending approval

| Topic | Recommendation |
|-------|----------------|
| Production resolver | Trusted **hostname** ? **`organization_domains`** |
| New platform table | **`organization_domains`** (�15.2) � **migrated Step 2E**; resolver **implemented Step 2F** |
| Local dev only | **`X-Organization-Slug: dan-cafe`** when development mode |
| JWT | Must match domain-resolved org |
| Mobile | One branded app + API base URL per organization |

---



---

## 16. Tenant resolution implementation (Step 2F)

> **Status:** Implemented in `src/`. **Authentication APIs and JWT tenant binding are not implemented yet.**

### 16.1 Components

| File | Role |
|------|------|
| `src/config/platformDb.ts` | Singleton platform `PrismaClient` + pool (`PLATFORM_DATABASE_URL`) |
| `src/config/db.ts` | **Legacy** singleton org client for `/api/user/*` only |
| `src/tenant/tenantResolver.service.ts` | Core resolution (hostname / dev slug) � no default tenant |
| `src/tenant/tenantMiddleware.ts` | Express middleware + skip prefixes + JSON errors |
| `src/tenant/organizationPrismaRegistry.ts` | Cached org `PrismaClient` per `organizationId` |
| `src/tenant/organizationDatabaseResolver.ts` | `EnvOrganizationDatabaseResolver` (Dan Cafe ? `ORGANIZATION_DATABASE_URL`; extensible for vault/config rows) |
| `src/tenant/hostname.ts` | Hostname normalization + trusted `Host` parsing |
| `src/tenant/tenantMode.ts` | Dev-only slug header gate (`NODE_ENV` / `TENANT_RESOLVER_MODE`) |
| `src/tenant/types.ts` | `TenantContext` on `req.tenant` |
| `src/shutdown.ts` | SIGINT/SIGTERM: disconnect registry, platform, legacy clients |
| `src/types/express.ts` | `Request.tenant` typing |

**Tests:** `src/tenant/*.test.ts` � run `npm test`.

### 16.2 Production resolution flow

1. **`TRUST_PROXY`** configured when behind a load balancer (`src/server.ts`).
2. Read trusted hostname from `Host` (via `getTrustedRequestHostname`).
3. Normalize hostname (lowercase, strip port).
4. Platform DB: `organization_domains` where `hostname`, `purpose = API`, include `organization`.
5. Reject if domain missing (**404**), domain `status !== ACTIVE` (**403**), org not `ACTIVE` or `deleted_at` set (**403**).
6. **`X-Organization-Slug` is ignored** in production.
7. `OrganizationPrismaRegistry.getClient(organizationId, slug)` ? future routes use `req.tenant.organizationPrisma`.
8. **Never** falls back to Dan Cafe or any default tenant.

### 16.3 Local development resolution flow

Enabled when `NODE_ENV=development` or `TENANT_RESOLVER_MODE=slug-header` (and **not** production):

1. If **`X-Organization-Slug: dan-cafe`** ? resolve `organizations` by slug on platform DB; map DB via `ORGANIZATION_DATABASE_URL`.
2. Else if **`Host`** matches a seeded domain (e.g. `api.dan-cafe.local`) ? same as production hostname path.
3. Else if no usable hostname ? **400** `TENANT_IDENTIFIER_REQUIRED` (no silent default).

Slug header is **never** honored when `NODE_ENV=production`.

### 16.4 Error responses

JSON body: `{ "error": "<CODE>", "message": "<text>" }`

| Code | HTTP | When |
|------|------|------|
| `TENANT_IDENTIFIER_REQUIRED` | 400 | Dev: no slug and no hostname |
| `TENANT_NOT_FOUND` | 404 | Unknown slug, unknown domain, invalid hostname |
| `TENANT_DOMAIN_DISABLED` | 403 | Domain row exists but `status !== ACTIVE` |
| `TENANT_ORGANIZATION_INACTIVE` | 403 | Org not `ACTIVE` or soft-deleted |
| `TENANT_DATABASE_NOT_CONFIGURED` | 503 | No env mapping for org slug (local V1) |

### 16.5 Request tenant context

After successful middleware, `req.tenant` contains:

| Field | Description |
|-------|-------------|
| `organizationId` | Platform UUID (future JWT must match) |
| `organizationSlug` | e.g. `dan-cafe` |
| `resolutionSource` | `hostname` or `development-slug-header` |
| `hostname` | Set when resolved via API domain |
| `organizationPrisma` | Cached org DB client for this tenant only |

### 16.6 Middleware skip prefixes

No tenant resolution (for legacy / future platform routes):

- `/api/user` � legacy User APIs (`src/config/db.ts`)

### 16.7 Prisma registry lifecycle

- **Key:** platform `organizationId`.
- **Create:** lazy on first request for that org; one `Pool` + `PrismaClient` per id.
- **Reuse:** same instance for subsequent requests (verified in tests).
- **Shutdown:** `organizationPrismaRegistry.disconnectAll()` then platform + legacy disconnect (`src/shutdown.ts`).
- **Secrets:** connection strings are not logged.

### 16.8 Security rules (implemented)

- Fail closed � no default organization.
- Domain must be `API` purpose and `ACTIVE`; org must be `ACTIVE` and not deleted.
- Org DB access for new modules must use **`req.tenant.organizationPrisma`**, not the legacy global client.
- Production ignores client-selected slug header.
- Structure supports future JWT check: `organizationId` / `organizationSlug` on context.

### 16.9 Legacy User APIs (unchanged)

`/api/user/*` **bypasses** tenant middleware. Controllers still import **`prisma` from `src/config/db.ts`**. Migrate to tenant context in a later step when auth and org schema are ready.



---

## 17. Module 1 � Authentication & Users (AUTH-1)

> **Status:** Design **approved** (AUTH-1). **Schema migrated (AUTH-2).** APIs/JWT **not implemented** yet (AUTH-3+).  
> **Scope:** Organization database auth tables only. **Platform Super Admin** remains on **`platform_admins`** (Platform DB) � separate boundary ([�12.4.12](#12412-authentication-security-boundaries)).  
> **Prerequisite:** Tenant resolution (�16) resolves org + `req.tenant.organizationPrisma` before auth handlers run on new routes.

### 17.1 Design principles

| Principle | Detail |
|-----------|--------|
| **One org DB = one user namespace** | All customers/staff/managers/admins for Dan Cafe live in Dan Cafe�s org DB. Same phone in Brand B�s DB is a **different person record**. |
| **Single identity table** | `users` for every human; **no** `role` column on `users`. |
| **Simple RBAC** | `roles` + `user_roles`; middleware checks role **keys** only (no permission matrix in V1). |
| **Split auth methods** | Customers: **phone + OTP**. Staff/managers/admins: **email + password** (password optional null for OTP-only users). |
| **Secrets** | `password_hash` and **hashed OTP** only � never plaintext passwords or OTP codes in DB/logs. |
| **Sessions** | Short-lived **access JWT** + **refresh token** stored as hash with rotation ([�17.8](#178-refresh_tokens--session-design)). |

### 17.2 Auth ERD (organization database)

```mermaid
erDiagram
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : assigned_to
  users ||--o{ refresh_tokens : sessions
  users ||--o{ otp_challenges : phone_otp
  users ||--o{ staff_branch_assignments : works_at
  branches ||--o{ staff_branch_assignments : staffed_by

  users {
    uuid id PK
    varchar phone_e164 UK_nullable
    varchar email UK_nullable
    varchar password_hash nullable
    varchar status
    timestamptz phone_verified_at
    timestamptz email_verified_at
  }
  roles {
    uuid id PK
    varchar key UK
  }
  user_roles {
    uuid id PK
    uuid user_id FK
    uuid role_id FK
  }
  otp_challenges {
    uuid id PK
    varchar phone_e164
    varchar purpose
    varchar code_hash
    timestamptz expires_at
    timestamptz consumed_at
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    varchar token_hash UK
    uuid token_family_id
    timestamptz expires_at
    timestamptz revoked_at
  }
  staff_branch_assignments {
    uuid id PK
    uuid user_id FK
    uuid branch_id FK
    boolean is_primary
  }
  branches {
    uuid id PK
    varchar code UK
  }
```

---

### 17.3 Table: `users`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Canonical **identity** for one organization: customers, employees, managers, and org admins. Lives only in the **organization PostgreSQL database** (not Platform DB). |
| **Prisma model (future)** | `User` ? table `users` (snake_case; replaces legacy `"User"`). |

#### Fields

| Column | Type | PK | Unique | Nullable | Default | Notes |
|--------|------|----|--------|----------|---------|-------|
| `id` | `UUID` | Yes | Yes | No | `gen_random_uuid()` | Public subject for JWT `sub` |
| `phone_e164` | `VARCHAR(20)` | | Partial UK* | Yes | | **Customer primary login id**; E.164 e.g. `+9665xxxxxxxx` |
| `email` | `VARCHAR(255)` | | Partial UK* | Yes | | Optional for customers; **required** for staff password login |
| `password_hash` | `VARCHAR(255)` | | | Yes | | bcrypt/argon2; **null** for OTP-only customers |
| `full_name` | `VARCHAR(255)` | | | Yes | | Display name; legacy `username` maps here |
| `preferred_locale` | `VARCHAR(10)` | | | Yes | | e.g. `ar-SA`, `en-SA`; optional V1 |
| `status` | `VARCHAR(32)` | | | No | `PENDING_VERIFICATION` | See [�17.3.1](#1731-user-status-values) |
| `phone_verified_at` | `TIMESTAMPTZ` | | | Yes | | Set after successful phone OTP verification |
| `email_verified_at` | `TIMESTAMPTZ` | | | Yes | | Set after email verification (future) or staff invite accept |
| `last_login_at` | `TIMESTAMPTZ` | | | Yes | | Updated on successful auth |
| `failed_password_attempts` | `SMALLINT` | | | No | `0` | Staff lockout counter (optional V1) |
| `password_locked_until` | `TIMESTAMPTZ` | | | Yes | | Temporary lock after failed password attempts |
| `created_at` | `TIMESTAMPTZ` | | | No | `now()` | |
| `updated_at` | `TIMESTAMPTZ` | | | No | | |
| `deleted_at` | `TIMESTAMPTZ` | | | Yes | | Soft delete; excluded from login |

\* **Partial unique indexes (recommended):**

- `UNIQUE (phone_e164) WHERE deleted_at IS NULL AND phone_e164 IS NOT NULL`
- `UNIQUE (email) WHERE deleted_at IS NULL AND email IS NOT NULL`

#### 17.3.1 User status values

| Value | Meaning |
|-------|---------|
| `PENDING_VERIFICATION` | Created but phone/email not fully verified (customers after register, before OTP) |
| `ACTIVE` | May authenticate and use permitted features |
| `DISABLED` | Admin-disabled; auth rejected |
| `LOCKED` | Temporary auth lock (password brute-force or security) |

**Recommendation:** use `LOCKED` + `password_locked_until` for staff; customers primarily gated by OTP rate limits and `DISABLED`.

#### 17.3.2 Phone storage (decision)

- **Store normalized E.164** in `phone_e164` (leading `+`, country code, no spaces).
- **Validate/normalize at API boundary** (libphonenumber or equivalent in implementation phase).
- **Uniqueness:** **yes, within one organization DB** among non-deleted rows with non-null phone � one customer account per phone per org.
- **Cross-org:** same E.164 in another org�s DB is allowed (separate databases).

#### 17.3.3 Email (decision)

- **Unique when present** (partial unique index above).
- Customers: optional profile field.
- Staff/managers/admins: **required** for email+password login (enforce in application rules).

#### 17.3.4 Verification timestamps (decision)

- **`phone_verified_at`** � **yes**; set on successful OTP verify; customer flows require non-null before issuing full session (configurable grace for profile completion).
- **`email_verified_at`** � **yes**; optional for customers; recommended before treating email as trusted contact.

#### Foreign keys

- Referenced by `user_roles.user_id`, `refresh_tokens.user_id`, `otp_challenges.user_id` (nullable on OTP until user exists), `staff_branch_assignments.user_id`, `user_roles.assigned_by_user_id`.

#### Indexes

- Partial uniques on `phone_e164`, `email` (see above).
- `INDEX (status) WHERE deleted_at IS NULL` � admin lists / auth checks.

#### Deletion

- **Soft delete** via `deleted_at`. Revoke refresh tokens on disable/delete (application).

#### Security-sensitive fields

- `password_hash` � never returned in APIs; never logged.
- Do not store OTP or refresh tokens on this table.

---

### 17.4 Table: `roles`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Small static catalog of org-scoped roles. **No permission engine** in V1 � route middleware checks `roles.key`. |

#### Fields

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `key` | `VARCHAR(64)` | | Yes | No | Machine key � see seed below |
| `name_en` | `VARCHAR(128)` | | | No | Admin UI |
| `name_ar` | `VARCHAR(128)` | | | Yes | Admin UI |
| `description` | `TEXT` | | | Yes | |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

#### Seed keys (AUTH-1 recommendation)

| `key` | Intended use |
|-------|----------------|
| `CUSTOMER` | Mobile app end users |
| `EMPLOYEE` | Branch staff (branch-scoped via assignments) |
| `MANAGER` | Branch or multi-branch manager |
| `ADMIN` | Organization administrator (org-wide) |

**Note:** Replaces earlier doc names `BRANCH_STAFF` / `ORG_ADMIN` � **pending your approval** ([�17.14](#1714-decisions-requiring-approval)).

#### Indexes

- Unique on `key`.

#### Deletion

- **Do not hard-delete** seeded roles in V1; disable assignment instead.

---

### 17.5 Table: `user_roles`

| Aspect | Detail |
|--------|--------|
| **Purpose** | Many-to-many **users ? roles**. Users may hold **multiple roles** (e.g. `EMPLOYEE` + `MANAGER`). |

#### Fields

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `user_id` | `UUID` | | | No | FK ? `users.id` **ON DELETE CASCADE** |
| `role_id` | `UUID` | | | No | FK ? `roles.id` **ON DELETE RESTRICT** |
| `assigned_by_user_id` | `UUID` | | | Yes | FK ? `users.id` **ON DELETE SET NULL**; null = system/self-serve (customer register) |
| `created_at` | `TIMESTAMPTZ` | | | No | |

#### Constraints

- **Unique** `(user_id, role_id)`.

#### Indexes

- `(user_id)`, `(role_id)`.

---

### 17.6 Table: `otp_challenges`

| Aspect | Detail |
|--------|--------|
| **Purpose** | **Customer phone OTP** lifecycle: issue, verify, audit. **Never store plaintext OTP.** |

#### Fields

| Column | Type | PK | Unique | Nullable | Default | Notes |
|--------|------|----|--------|----------|---------|-------|
| `id` | `UUID` | Yes | Yes | No | | Public challenge id (optional client reference) |
| `user_id` | `UUID` | | | Yes | | FK ? `users.id` **ON DELETE CASCADE**; null for first-time register before user row |
| `phone_e164` | `VARCHAR(20)` | | | No | | Target phone (normalized E.164) |
| `purpose` | `VARCHAR(32)` | | | No | | See [�17.6.1](#1761-otp-purpose-values) |
| `code_hash` | `VARCHAR(255)` | | | No | | HMAC-SHA256 or bcrypt of OTP; **never plaintext** |
| `expires_at` | `TIMESTAMPTZ` | | | No | | e.g. now + 5 minutes (config) |
| `consumed_at` | `TIMESTAMPTZ` | | | Yes | | Set when OTP successfully verified (single use) |
| `attempt_count` | `SMALLINT` | | | No | `0` | Failed verify attempts for this challenge |
| `max_attempts` | `SMALLINT` | | | No | `5` | After max ? reject verify; mark consumed or expired |
| `last_attempt_at` | `TIMESTAMPTZ` | | | Yes | | Brute-force analytics |
| `created_at` | `TIMESTAMPTZ` | | | No | | |
| `ip_address` | `INET` | | | Yes | | Requester IP (audit / rate limit) |
| `user_agent` | `TEXT` | | | Yes | | Optional fingerprint |
| `delivery_channel` | `VARCHAR(16)` | | | No | `SMS` | Future: `WHATSAPP` |
| `provider_message_id` | `VARCHAR(128)` | | | Yes | | SMS gateway id (no PII) |

#### 17.6.1 OTP purpose values

| Value | Use |
|-------|-----|
| `LOGIN` | Existing customer login |
| `REGISTER` | New customer registration |
| `PHONE_CHANGE` | Future � verify new phone |

#### OTP strategy (decision)

| Topic | Recommendation |
|-------|----------------|
| **Storage** | **Hash only** (`code_hash`); use server-side pepper + HMAC-SHA256 (fast compare) or bcrypt (slower). |
| **TTL** | **5 minutes** default (`expires_at`) � configurable via env. |
| **Max attempts** | **5** per challenge (`max_attempts`); increment `attempt_count` on failure. |
| **Single use** | Set `consumed_at` on success; reject further verifies. |
| **Active challenge** | At most **one active** (unexpired, unconsumed) challenge per `(phone_e164, purpose)` � enforce in service layer; optional partial unique in DB (advanced). |
| **Rate limits** | Per phone + per IP sliding window (implementation); persist **`ip_address`**, **`created_at`**, counts for audit. |
| **Redis (future)** | **Hot path:** store active OTP hash + attempt counter in Redis with TTL; **Postgres:** insert row on issue, update on consume/fail for **audit/compliance**. V1 may be Postgres-only if volume low; design supports Redis without schema break. |

#### Indexes

- `(phone_e164, created_at DESC)` � recent challenges / rate limit queries.
- `(expires_at)` � cleanup job for expired rows.
- `(user_id)` where not null.

#### Deletion

- Hard-delete expired rows older than retention (e.g. 90 days) via scheduled job; keep recent rows for fraud investigation.

---

### 17.7 Table: `refresh_tokens` (session design)

| Aspect | Detail |
|--------|--------|
| **Purpose** | **Refresh token rotation** and session revocation for org users (customers + staff). **Never store raw refresh token.** |

#### Fields

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `user_id` | `UUID` | | | No | FK ? `users.id` **ON DELETE CASCADE** |
| `token_hash` | `VARCHAR(255)` | | Yes | No | SHA-256 of refresh token (or HMAC with pepper) |
| `token_family_id` | `UUID` | | | No | Rotation family � detect reuse/theft |
| `expires_at` | `TIMESTAMPTZ` | | | No | e.g. 30 days sliding |
| `revoked_at` | `TIMESTAMPTZ` | | | Yes | Manual logout / admin revoke |
| `consumed_at` | `TIMESTAMPTZ` | | | Yes | Set when rotated (old token consumed) |
| `replaced_by_token_id` | `UUID` | | | Yes | FK ? `refresh_tokens.id` **ON DELETE SET NULL** |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `last_used_at` | `TIMESTAMPTZ` | | | Yes | Optional activity tracking |
| `ip_address` | `INET` | | | Yes | Issuing IP |
| `user_agent` | `TEXT` | | | Yes | |
| `device_label` | `VARCHAR(128)` | | | Yes | Optional client-provided label |
| `auth_method` | `VARCHAR(32)` | | | No | `OTP`, `PASSWORD` � audit |

#### Refresh / session strategy (decision)

| Topic | Recommendation |
|-------|----------------|
| **Raw token** | Issued once to client; only **hash** persisted. |
| **Rotation** | On refresh: mark old row `consumed_at`, insert new row, link `replaced_by_token_id`; same `token_family_id`. |
| **Reuse detection** | If consumed token presented again ? revoke **entire family** (`token_family_id`). |
| **Revocation** | Logout sets `revoked_at`; admin disable user revokes all active tokens for `user_id`. |
| **Access token** | Short-lived JWT (e.g. 15m) � not stored in DB; includes `organizationId`, `organizationSlug`, `sub`, role keys. |
| **Expiry** | Refresh **30 days** default � pending approval. |

#### Indexes

- Unique `token_hash`.
- `(user_id, revoked_at, expires_at)` � list/revoke sessions.
- `(token_family_id)`.

#### Deletion

- Hard-delete expired+revoked rows after retention window.

---

### 17.8 Employee branch assignment (design only � not on `users`)

| Aspect | Detail |
|--------|--------|
| **Recommendation** | **Do not** put `branch_id` on `users`. Use join table **`staff_branch_assignments`** when branch portal ships (may migrate in AUTH-2 or branch module). |

#### Proposed table: `staff_branch_assignments`

| Column | Type | PK | Unique | Nullable | Notes |
|--------|------|----|--------|----------|-------|
| `id` | `UUID` | Yes | Yes | No | |
| `user_id` | `UUID` | | | No | FK ? `users.id` **ON DELETE CASCADE** |
| `branch_id` | `UUID` | | | No | FK ? `branches.id` **ON DELETE CASCADE** |
| `is_primary` | `BOOLEAN` | | | No | Default `false`; one primary branch per user (app enforced) |
| `is_active` | `BOOLEAN` | | | No | Default `true` |
| `created_at` | `TIMESTAMPTZ` | | | No | |
| `updated_at` | `TIMESTAMPTZ` | | | No | |

- **Unique** `(user_id, branch_id)`.
- **Indexes:** `(branch_id, is_active)`, `(user_id, is_active)`.
- **`ADMIN`:** typically **no** branch rows (org-wide).
- **`EMPLOYEE` / `MANAGER`:** one or more assignments; authorization checks branch id against this table.

---

### 17.9 Legacy `"User"` table ? approved auth model

**Current state (organization DB):**

| Legacy (`"User"`) | Migration |
|-------------------|-----------|
| `id` | Preserve UUID where possible |
| `username` | ? `users.full_name` |
| `email` | ? `users.email` |
| `password` | ? `users.password_hash` (re-hash if legacy stored plaintext � today plaintext in column; **must rehash** on first login or migration script) |
| `createdAt` / `updatedAt` | ? `created_at` / `updated_at` |

**Table is empty** � simplifies AUTH-2 migration.

**Migration history rule:**

- Keep **`20261003200609_init_user`** immutable (creates `"User"`).
- **Forward-only** migration(s): create `users`, `roles`, `user_roles`, `otp_challenges`, `refresh_tokens`; seed roles; optionally **drop `"User"`** in a later migration once legacy `/api/user` routes retired.
- Prisma: replace model `User` with `users` mapping; do not rewrite old migration SQL.

**Legacy API (`/api/user/*`):**

- Remains on global `src/config/db.ts` until explicitly migrated.
- New auth APIs use **`req.tenant.organizationPrisma`** only.
- Deprecate and remove legacy routes after Flutter moves to phone OTP + new paths.

---

### 17.10 Authentication flows (high level � not implemented)

All flows assume **tenant already resolved** (�16) on org API host (or dev slug header).

#### 17.10.1 Customer � phone OTP

```mermaid
sequenceDiagram
  participant App as Customer App
  participant API as Org API
  participant DB as Org DB
  participant SMS as SMS Provider

  App->>API: POST /api/auth/customer/otp/request { phone }
  API->>DB: Insert otp_challenges (hash, expires)
  API->>SMS: Send OTP (implementation later)
  API-->>App: 202 challenge accepted

  App->>API: POST /api/auth/customer/otp/verify { phone, code }
  API->>DB: Validate hash, attempts, expiry
  alt New user REGISTER
    API->>DB: Insert users + user_roles CUSTOMER
  end
  API->>DB: Update phone_verified_at, issue refresh_tokens
  API-->>App: 200 access JWT + refresh token
```

#### 17.10.2 Staff � email + password

```mermaid
sequenceDiagram
  participant Web as Staff Client
  participant API as Org API
  participant DB as Org DB

  Web->>API: POST /api/auth/staff/login { email, password }
  API->>DB: Load user by email, check roles (EMPLOYEE/MANAGER/ADMIN)
  API->>API: Verify password_hash, status ACTIVE
  API->>DB: Insert refresh_tokens (family)
  API-->>Web: 200 access JWT + refresh token
```

**Future:** org admin creates staff users (email, roles, branch assignments) � separate admin API (planned).

---

### 17.11 Security rules (auth module)

| Rule | Detail |
|------|--------|
| **No default tenant / user** | Auth always within resolved org context. |
| **Org JWT boundary** | Access token signed with **org** secret; claims include `organizationId`, `organizationSlug`, `sub`, `roles[]`. Must match `req.tenant` ([�15.4](#154-jwt-and-tenant-binding)). |
| **Platform JWT** | Must **not** access org customer/staff routes (except dedicated platform routes). |
| **Password** | bcrypt (cost ? 12) or argon2id; constant-time compare. |
| **OTP** | Hash + expiry + max attempts + rate limits; no OTP in logs/responses. |
| **Refresh** | Hash only; rotation + family revocation on theft suspicion. |
| **Role checks** | Staff routes require appropriate role key; branch routes additionally check `staff_branch_assignments`. |
| **PII logging** | Do not log phone, email, tokens, password hashes, connection strings. |

---

### 17.12 Planned auth API endpoints (NOT IMPLEMENTED)

> Prefix: **`/api/auth`** on tenant-resolved routes (middleware **not** skipped). Legacy **`/api/user/*`** remains until migration.

#### Customer (PLANNED)

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/auth/customer/otp/request` | Unified customer OTP � **`LOGIN` purpose only** (�18.4) |
| `POST` | `/api/auth/customer/otp/verify` | Verify OTP; create or auth user; tokens (**�18.5 planned**) |
| `POST` | `/api/auth/token/refresh` | Rotate refresh token; new access JWT |
| `POST` | `/api/auth/logout` | Revoke current refresh token |
| `GET` | `/api/auth/me` | Current user profile + roles |

#### Staff / org (PLANNED)

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/auth/staff/login` | Email + password for EMPLOYEE/MANAGER/ADMIN |
| `POST` | `/api/auth/token/refresh` | Shared refresh endpoint (auth_method aware) |
| `POST` | `/api/auth/logout` | Shared logout |
| `GET` | `/api/auth/me` | Shared profile |

#### Admin provisioning (PLANNED � later slice)

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/admin/users` | Create staff user, assign roles/branches |
| `PATCH` | `/api/admin/users/:id/status` | Disable/enable user |

**Expected error codes (PLANNED):** align with tenant errors where applicable; add `AUTH_INVALID_CREDENTIALS` (401), `AUTH_OTP_EXPIRED` (400), `AUTH_OTP_LOCKED` (429), `AUTH_FORBIDDEN` (403).

---

### 17.13 AUTH-1 implementation sequence (after approval)

1. **AUTH-2:** Prisma models + migration (org DB); seed `roles`; drop or deprecate `"User"`.
2. **AUTH-3:** Customer OTP request/verify + JWT + refresh (no SMS prod until provider configured).
3. **AUTH-4:** Staff login + role middleware.
4. **AUTH-5:** Migrate `/api/user` or remove; Flutter contract update.

---

### 17.14 Decisions requiring approval

| # | Topic | Recommendation | Alternatives |
|---|--------|----------------|--------------|
| 1 | Role keys | **Approved** � `CUSTOMER`, `EMPLOYEE`, `MANAGER`, `ADMIN` (seeded AUTH-2) | � |
| 2 | OTP TTL | **Approved � 5 minutes** | � |
| 3 | OTP max attempts | **Approved � 5** (default `max_attempts` column) | � |
| 4 | Refresh token TTL | 30 days, rotated each use | 7 days; no rotation |
| 5 | Access JWT TTL | **Approved � 15 minutes** (implement AUTH-3+) | � |
| 6 | Customer register/login | **Approved � unified** OTP verify creates user or logs in (�18); single API pair | Separate register/login APIs rejected |
| 7 | Postgres-only OTP V1 | **Approved** for V1 | Redis optional later |
| 8 | Drop `"User"` table | Drop in migration after legacy routes removed | Keep view for compatibility |
| 9 | `failed_password_attempts` on `users` | **Implemented AUTH-2** | � |
| 10 | Staff self-registration | Disabled � admin-created only | Invite link flow |

---


### 17.15 AUTH-2 implementation (organization schema)

> **Status:** **Implemented** (2026-10-04). No auth HTTP APIs in this step.

| Item | Detail |
|------|--------|
| **Migration** | `20261004230000_add_organization_auth` |
| **Schema file** | `prisma/organization/schema.prisma` |
| **Legacy** | `"User"` table + `LegacyUser` model retained; legacy controller uses `prisma.legacyUser` |
| **New identity** | `OrganizationUser` ? `users` (snake_case) |
| **Role seed** | `prisma/organization/seed.ts` � `npm run prisma:seed:organization` (idempotent upsert on `roles.key`) |
| **Approved security (locked for implementation)** | Access JWT **15m**; OTP **5m** expiry, **5** max attempts; Postgres OTP V1; staff lockout fields on `users` |
| **Not in AUTH-2** | `staff_branch_assignments`, auth routes, JWT middleware, SMS provider |

**Deploy note:** If `prisma migrate deploy` does not apply SQL (see �14 **ORGANIZATION-MIGRATE-DEPLOY-001**), use `prisma db execute --file prisma/organization/migrations/20261004230000_add_organization_auth/migration.sql` and record `_prisma_migrations`.



---

## 18. AUTH-3 � Customer phone OTP API design (planning)

> **Status:** API #1 **implemented** (AUTH-3a). API #2 verify **designed** (AUTH-3b, �18.5) � **not implemented**.  
> **Depends on:** Tenant resolution (�16), org auth schema (�17.15), `req.tenant.organizationPrisma`.

### 18.1 Approved product decisions (AUTH-3)

| Decision | Detail |
|----------|--------|
| **Unified customer auth** | One flow for **registration and login** � mobile app does **not** call separate Register vs Login APIs. |
| **Flow** | Phone ? request OTP ? verify OTP ? create customer if missing else authenticate existing ? session/tokens (tokens on **verify** � API #2). |
| **SMS provider** | **Not finalized.** V1 dev returns OTP in response only under explicit dev mode; production never exposes OTP. |
| **Access JWT TTL** | **15 minutes** (approved). |
| **OTP TTL / attempts** | **5 minutes**, **5** max verify attempts per challenge (approved). |
| **OTP storage** | Postgres V1; **hash only** in `otp_challenges.code_hash`. |

### 18.2 Unified registration / login (conceptual)

```mermaid
sequenceDiagram
  participant App as Customer App
  participant API as Org API
  participant DB as Org DB
  participant SMS as SmsProvider

  Note over App,SMS: Single flow � no separate register API

  App->>API: POST /api/auth/customer/otp/request { phone }
  Note over API: Tenant resolved (�16)
  API->>DB: Rate limits, supersede prior challenge, insert otp_challenges
  alt Listed Developer OTP number
    API-->>App: 200 (no SMS, no OTP in body)
  else Production
    API->>SMS: send OTP (future)
    API-->>App: 200 (no OTP in body)
  end

  App->>API: POST /api/auth/customer/otp/verify { phone, code } (PLANNED � API #2)
  API->>DB: Validate challenge
  alt User not found for phone
    API->>DB: Insert users + user_roles CUSTOMER
  else User exists
    API->>DB: Authenticate (status ACTIVE)
  end
  API->>DB: refresh_tokens + phone_verified_at
  API-->>App: access JWT + refresh token
```

### 18.3 OTP `purpose` recommendation (API #1 and #2)

**Recommendation:** use **`OtpChallengePurpose.LOGIN`** for **all** unified customer phone OTP requests and verifications.

| Rationale | Detail |
|-----------|--------|
| Single purpose | Request and verify always use `purpose = LOGIN`; no branch on REGISTER vs LOGIN in the client. |
| Account creation timing | Whether the user is new is decided **only in verify** (API #2) by looking up `users.phone_e164`. |
| Enum values | Keep `REGISTER` and `PHONE_CHANGE` in the enum for possible future explicit flows; **do not use** for the unified customer app path in V1. |

**Optional later:** deprecate `REGISTER` in application docs or use it only if product adds a separate onboarding path.

---

### 18.4 API #1 � `POST /api/auth/customer/otp/request` (implementation design)

> **Authentication:** None (public endpoint).  
> **Tenant:** **Required** � route is **not** in tenant skip list; `tenantResolverMiddleware` must run first. Use **`req.tenant.organizationPrisma`** for all DB access.  
> **Legacy `/api/user/*`:** unchanged; not used by this API.

#### 18.4.1 HTTP contract

| Item | Value |
|------|--------|
| **Method / path** | `POST /api/auth/customer/otp/request` |
| **Content-Type** | `application/json` |
| **Success status** | **`200 OK`** |

#### 18.4.2 Request

**Headers (tenant)**

| Header | Required | Notes |
|--------|----------|--------|
| `Host` | Production | Trusted org API hostname (�16) |
| `X-Organization-Slug` | Dev only | e.g. `dan-cafe` when development slug mode allowed |

**Body**

```json
{
  "phone": "+966501234567"
}
```

| Field | Type | Required | Rules |
|-------|------|----------|--------|
| `phone` | string | **Yes** | Non-empty. Accept E.164 or national format; **server normalizes** to E.164 (�18.4.3). |

**Rejected examples:** missing `phone`, blank string, unparseable number ? **400** `AUTH_INVALID_PHONE`.

#### 18.4.3 Phone normalization (E.164)

| Step | Rule |
|------|------|
| 1 | Trim whitespace; reject empty. |
| 2 | Parse with default region **`SA`** (configurable `DEFAULT_PHONE_REGION`, align with Dan Cafe `ar-SA`). |
| 3 | Persist and match using **`phone_e164`** (e.g. `+9665xxxxxxxx`). |
| 4 | Reject invalid / non-mobile if product rule requires mobile-only (recommended for customer OTP). |

**Uniqueness:** not checked on request � same phone may request OTP whether or not `users` row exists (unified flow).

#### 18.4.4 Success response

**Production (and dev when OTP not returned)**

```json
{
  "success": true,
  "message": "OTP generated successfully",
  "data": {
    "expiresIn": 300,
    "retryAfter": 60,
    "challengeId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

| Field | Type | Notes |
|-------|------|--------|
| `success` | boolean | `true` |
| `message` | string | User-safe; no OTP content |
| `data.expiresIn` | number | Seconds until expiry (**300** = 5 minutes) |
| `data.retryAfter` | number | Minimum seconds before another request for same phone (resend cooldown) |
| `data.challengeId` | string (UUID) | Optional client correlation for verify (API #2); **recommended** |

**No response ever contains an OTP, in any environment.**

#### 18.4.5 OTP generation and hashing

| Step | Specification |
|------|----------------|
| **Generate** | Cryptographically secure **6-digit** numeric code (e.g. `100000`�`999999` or zero-padded 6 digits). |
| **Hash** | Store **`code_hash` only** � recommend **HMAC-SHA256**(`otp`, `OTP_PEPPER`) hex or base64; pepper from env **`OTP_PEPPER`** (required in production). |
| **Never** | Persist plaintext OTP; log plaintext OTP; return OTP except dev mode (�18.4.10). |
| **Verify (API #2)** | Constant-time compare of hash of submitted code with `code_hash`. |

#### 18.4.6 Challenge row (`otp_challenges`)

| Column | Value on create |
|--------|-----------------|
| `id` | New UUID ? exposed as `challengeId` |
| `user_id` | **`null`** (user may not exist until verify) |
| `phone_e164` | Normalized E.164 |
| `purpose` | **`LOGIN`** (unified customer flow) |
| `code_hash` | Hashed OTP |
| `expires_at` | `now + 5 minutes` |
| `consumed_at` | `null` |
| `attempt_count` | `0` |
| `max_attempts` | **`5`** |
| `last_attempt_at` | `null` |
| `delivery_channel` | `SMS` |
| `ip_address` | From request (if available) |
| `user_agent` | From request header |
| `provider_message_id` | `null` until SMS provider returns id |

**Database client:** `req.tenant.organizationPrisma` only.

#### 18.4.7 Superseding previous active challenges

Before insert, **invalidate** prior open challenges for the same **`phone_e164`** + **`purpose = LOGIN`**:

- Condition: `consumed_at IS NULL` AND `expires_at > now()`
- Action: set `consumed_at = now()` (superseded by new request) � do not delete (audit trail).

Ensures at most one valid OTP per phone for unified login at a time.

#### 18.4.8 Rate limiting and resend cooldown

| Control | Recommended default | HTTP | Code |
|---------|---------------------|------|------|
| **Resend cooldown** | **60 seconds** since last `otp_challenges.created_at` for same `phone_e164` + `LOGIN` | 429 | `AUTH_OTP_RESEND_TOO_SOON` |
| **Per-phone hourly cap** | **5** requests / hour / phone | 429 | `AUTH_OTP_RATE_LIMITED` |
| **Per-IP hourly cap** | **20** requests / hour / IP | 429 | `AUTH_OTP_RATE_LIMITED` |

Implement V1 using **`otp_challenges`** timestamps + `ip_address` (Postgres); Redis optional later for hot counters.

**Response when rate limited:** include `retryAfter` seconds in error payload when applicable.

#### 18.4.9 Future `SmsProvider` (not implemented in AUTH-3 doc step)

```typescript
// Conceptual � implementation in AUTH-3 code slice
interface SmsProvider {
  sendOtp(params: {
    phoneE164: string;
    otpCode: string;
    organizationSlug: string;
    locale?: string;
  }): Promise<{ providerMessageId?: string }>;
}
```

| Environment | Behavior |
|-------------|----------|
| **Production** | Real provider selected by config; OTP sent off-device; **`provider_message_id`** stored when returned. |
| **Without a provider** | Requests fail with `AUTH_SMS_UNAVAILABLE`. Use a Developer OTP number (see 18.4.10). |

Customer flow **does not change** when provider is swapped.

#### 18.4.10 Developer OTP

Replaces the removed `OTP_DEV_MODE` / `devOtp` response. An ERP ADMIN can list +966 or +92 numbers that log in with a fixed 6-digit code and never receive SMS. It works in every environment, production included, and does not depend on `NODE_ENV` or the hostname.

**A developer login needs all of these:**

1. `DEVELOPER_OTP_ENABLED=true` on the server (unset or any other value = off).
2. The global switch in ERP > Developer OTP, off by default.
3. An active entry for exactly that number.

**Rules**

- An unlisted Pakistani number always gets `AUTH_INVALID_PHONE`, whatever `OTP_ALLOWED_COUNTRIES` says. Every other customer uses Taqnyat.
- A listed number never receives SMS. While its entry or the feature is off it cannot log in; delete the entry to return the number to normal use.
- A number that already has any account (customer, staff, or closed) cannot be listed: `DEVELOPER_PHONE_IN_USE`.
- Developer logins create a separate account with `users.is_developer_account = true` and the CUSTOMER role only. An SMS login cannot open it, and it can never get staff access.
- Codes are stored as an HMAC bound to the entry. They are never returned, logged, or shown again.
- The normal cooldown, phone and IP limits, 5-minute expiry, and 5 attempts per challenge apply. After 10 wrong codes in a row the entry locks itself; an ADMIN unlocks it by enabling it again.
- Disabling, changing the code, or switching the feature on or off ends sessions, live sockets, and pending challenges at once. Deleting an entry or changing its number also closes the developer account.
- All changes and login attempts are written to `developer_otp_audits` with a masked phone.

**API (ADMIN only, `/api/admin/developer-otp`):** `GET|PUT /settings`, `GET|POST /entries`, `PATCH|DELETE /entries/:id`, `PUT /entries/:id/otp`, `GET /audits`.

**Tests:** `src/modules/developerOtp/developerOtp.integration.test.ts` runs the real app with `NODE_ENV=production` against an empty local PostgreSQL. It is skipped unless `DEVELOPER_OTP_TEST_DATABASE_URL` is set; the command is in the file.

#### 18.4.11 Error responses (API #1)

JSON shape (align with tenant errors):

```json
{
  "success": false,
  "error": "AUTH_OTP_RATE_LIMITED",
  "message": "Too many OTP requests. Try again later.",
  "retryAfter": 45
}
```

| Code | HTTP | When |
|------|------|------|
| `VALIDATION_ERROR` | 400 | Malformed JSON / missing `phone` |
| `AUTH_INVALID_PHONE` | 400 | Normalization failed / invalid number |
| `AUTH_OTP_RESEND_TOO_SOON` | 429 | Resend cooldown |
| `AUTH_OTP_RATE_LIMITED` | 429 | Hourly cap (phone or IP) |
| `TENANT_*` | 4xx | Tenant middleware (�16) |
| `INTERNAL_ERROR` | 500 | Unexpected failure (no leak of OTP) |

#### 18.4.12 Processing order (handler checklist)

1. Ensure `req.tenant` present (middleware).
2. Parse and validate JSON body.
3. Normalize `phone` ? `phone_e164`.
4. Enforce resend cooldown + rate limits (read `otp_challenges`).
5. Supersede active challenges (update `consumed_at`).
6. Generate OTP; compute `code_hash`; insert new `otp_challenges` row.
7. If the number is a listed developer number, send nothing; else call `SmsProvider`.
8. Return **200** with `expiresIn`, `retryAfter`, `challengeId`.

#### 18.4.13 Tests required (before API #1 done)

| Area | Cases |
|------|--------|
| **Validation** | Missing phone; invalid phone ? 400 |
| **Normalization** | SA national ? E.164 |
| **Tenant** | Reject without tenant context (integration) |
| **DB** | Row created with `purpose=LOGIN`, `max_attempts=5`, `user_id` null |
| **Supersede** | Second request invalidates first challenge (`consumed_at` set) |
| **Cooldown** | Second request within 60s ? 429 |
| **Rate limit** | Exceed phone/IP caps ? 429 |
| **Developer OTP** | Works only with server flag, ERP switch, and active entry; never returns a code |
| **Security** | Response/logs never contain OTP in production mode; DB holds hash not plaintext |

---

### 18.5 API #2 — `POST /api/auth/customer/otp/verify` (AUTH-3b)

> **Status:** **Implemented** (§18.14). Design reference below. Completes unified customer registration/login after API #1 (`�18.10`).

**Authentication:** None (public). **Tenant:** **Required** � all reads/writes via `req.tenant.organizationPrisma` only.

#### 18.5.1 Request body � recommendation

**Recommended (minimal, safest):**

```json
{
  "challengeId": "550e8400-e29b-41d4-a716-446655440000",
  "otp": "123456"
}
```

| Field | Required | Notes |
|-------|----------|--------|
| `challengeId` | **Yes** | UUID from API #1 `data.challengeId`; primary lookup key |
| `otp` | **Yes** | 6-digit string; validated format before hash compare |

**Optional hardening (recommended for Flutter):**

```json
{
  "challengeId": "...",
  "otp": "123456",
  "phone": "+966501234567"
}
```

| Field | Required | Notes |
|-------|----------|--------|
| `phone` | No | If present, **must** normalize to same `phone_e164` as stored on the challenge; else **400** `AUTH_PHONE_MISMATCH`. Prevents verifying a challenge against a mismatched UI state. |

**Why not require `phone`?**

- `challengeId` is an unguessable UUID scoped to the **tenant org DB**; the challenge row already stores authoritative `phone_e164`.
- Requiring phone duplicates data and increases client bugs (wrong phone + right OTP).
- Optional `phone` gives defense-in-depth without blocking clients that only store `challengeId`.

**Not accepted:** verify-by-phone-only without `challengeId` (ambiguous if multiple challenges existed before supersede).

#### 18.5.2 Verification flow (ordered)

All steps inside **`req.tenant`** context (organization DB).

```mermaid
sequenceDiagram
  participant API
  participant DB as Org DB (transaction)

  API->>DB: BEGIN
  API->>DB: SELECT otp_challenges BY id FOR UPDATE
  alt missing / wrong tenant
    API-->>API: 404 AUTH_CHALLENGE_NOT_FOUND
  end
  API->>API: purpose=LOGIN, not consumed, not expired
  API->>API: HMAC compare otp
  alt wrong OTP
    API->>DB: increment attempt_count
    API->>DB: COMMIT
    API-->>API: 401 AUTH_OTP_INVALID
  end
  API->>DB: consumed_at = now
  API->>DB: find/create user + user_roles (CUSTOMER)
  API->>DB: insert refresh_tokens (hash)
  API->>DB: COMMIT
  API->>API: mint access JWT (15m)
  API-->>API: 200 + tokens
```

| Step | Rule |
|------|------|
| 1 | Validate JSON: `challengeId` (UUID), `otp` (6 digits). |
| 2 | Optional: normalize `phone` and cross-check challenge `phone_e164`. |
| 3 | **Transaction** (see �18.5.4): load challenge **`FOR UPDATE`** by `id`. |
| 4 | Reject if not found ? **404** `AUTH_CHALLENGE_NOT_FOUND` (generic message). |
| 5 | Reject if `purpose !== LOGIN` ? **400** `AUTH_OTP_INVALID` (or 404 to avoid leaking). |
| 6 | Reject if `consumed_at` set ? **400** `AUTH_OTP_ALREADY_USED`. |
| 7 | Reject if `expires_at <= now()` ? **400** `AUTH_OTP_EXPIRED`. |
| 8 | Reject if `attempt_count >= max_attempts` ? **429** `AUTH_OTP_MAX_ATTEMPTS`. |
| 9 | Compare OTP to `code_hash` (same HMAC as API #1). |
| 10 | **On failure:** increment `attempt_count`, set `last_attempt_at`; commit; **401** `AUTH_OTP_INVALID` (same message whether wrong digit or max reached on next try). |
| 11 | **On success:** set `consumed_at = now()`. |
| 12 | Resolve user by challenge `phone_e164` (�18.5.5�18.5.6). |
| 13 | Insert `refresh_tokens` (�18.11). |
| 14 | Commit transaction. |
| 15 | Issue access JWT (�18.11); return **200** (�18.5.8). |

**Replay:** consumed challenge cannot be reused. **Concurrent requests:** row lock on challenge ensures only one successful verify.

#### 18.5.3 Security (verify-specific)

| Rule | Detail |
|------|--------|
| No plaintext OTP | Never log or persist submitted OTP. |
| Tenant isolation | Challenge must exist in **current** org DB only. |
| Generic errors | Wrong OTP vs missing challenge: prefer **401/404** without revealing user existence. |
| User enumeration | Do not return different messages for �no user� vs �bad OTP� beyond flow type on **success** only. |
| JWT binding | Access token claims **must** match `req.tenant.organizationId` / `organizationSlug` (�18.11). |
| Staff on customer OTP | Existing user **without** `CUSTOMER` role (staff/admin only) ? **403** `AUTH_CUSTOMER_ACCESS_DENIED` � do not auto-add CUSTOMER to staff phones without policy approval. |

#### 18.5.4 Transaction boundaries

Use a **single database transaction** (Prisma `$transaction`) for:

1. Lock + read `otp_challenges`
2. Failed attempt update **or** success path: consume challenge
3. `users` insert/update + `user_roles` insert (if needed)
4. `refresh_tokens` insert

**After commit:** mint JWT in application layer (no JWT in DB). If JWT signing fails, refresh row exists � implement compensating revoke or sign inside request with rollback on sign failure (implementation detail: prefer sign **before** commit refresh row, or delete refresh row on sign failure in same extended flow).

**Recommended:** generate refresh token + hash, prepare JWT payload from committed user id/roles inside transaction callback, commit, then return tokens.

#### 18.5.5 New user (registration path)

After OTP success, `users` row **not found** for `phone_e164` (`deleted_at` null):

| Field / action | Value |
|----------------|--------|
| `phone_e164` | From challenge |
| `status` | **`ACTIVE`** (phone verified by OTP) |
| `phone_verified_at` | `now()` |
| `password_hash` | `null` |
| `user_roles` | Insert **`CUSTOMER`** (`assigned_by_user_id` null) |
| `otp_challenges.user_id` | Optional backfill link to new user id (not required for V1) |

Set `flow = "registration"` in response (�18.5.8).

#### 18.5.6 Existing user (login path)

Find `users` where `phone_e164` matches and `deleted_at` is null:

| Status | Behavior |
|--------|----------|
| **`ACTIVE`** | Allow; set/update `phone_verified_at`, `last_login_at` |
| **`PENDING_VERIFICATION`** | Promote to **`ACTIVE`**, set `phone_verified_at`, `last_login_at` |
| **`DISABLED`** | **403** `AUTH_ACCOUNT_DISABLED` |
| **`LOCKED`** | **403** `AUTH_ACCOUNT_LOCKED` (if `password_locked_until` in future, same code) |
| **Soft-deleted** (`deleted_at` set) | Treat as **no user** ? **registration path** OR **403** `AUTH_ACCOUNT_NOT_AVAILABLE` � **recommend 403** to avoid reviving deleted accounts via OTP without admin |

**CUSTOMER role:**

- If user has **`CUSTOMER`** in `user_roles` ? login (`flow = "login"`).
- If user exists but **no** `CUSTOMER` role (staff-only account) ? **403** `AUTH_CUSTOMER_ACCESS_DENIED`.
- If user has CUSTOMER plus staff roles ? login; JWT includes all role keys (client may ignore non-customer).

**No duplicate user:** rely on partial unique index on `phone_e164`; handle unique violation as **409** `AUTH_PHONE_ALREADY_REGISTERED` (race on concurrent registration) � retry login path once.

#### 18.5.7 User status summary

| Status | OTP verify result |
|--------|-------------------|
| `PENDING_VERIFICATION` | Success ? **`ACTIVE`** |
| `ACTIVE` | Success ? login |
| `DISABLED` | **403** |
| `LOCKED` | **403** |
| Soft-deleted | **403** (recommended) or new registration (not recommended) |

#### 18.5.8 Success response (**200**)

```json
{
  "success": true,
  "message": "Authentication successful",
  "data": {
    "flow": "registration",
    "user": {
      "id": "uuid",
      "phoneE164": "+966501234567",
      "fullName": null,
      "email": null,
      "status": "ACTIVE"
    },
    "roles": ["CUSTOMER"],
    "accessToken": "<jwt>",
    "refreshToken": "<opaque>",
    "accessTokenExpiresIn": 900
  }
}
```

| Field | Notes |
|-------|--------|
| `flow` | `"registration"` \| `"login"` � useful for Flutter analytics/onboarding |
| `user` | No `password_hash`, internal lockout counters, or deleted timestamps |
| `roles` | Array of role **keys** from `user_roles` |
| `accessTokenExpiresIn` | Seconds (**900** = 15 minutes) |
| `refreshToken` | Opaque random string; **only** in this response and refresh endpoint |

#### 18.5.9 Error responses

JSON: `{ "success": false, "error": "<CODE>", "message": "..." }`

| Code | HTTP | When |
|------|------|------|
| `VALIDATION_ERROR` | 400 | Bad JSON, missing fields, OTP format |
| `AUTH_PHONE_MISMATCH` | 400 | Optional `phone` does not match challenge |
| `AUTH_CHALLENGE_NOT_FOUND` | 404 | Unknown `challengeId` in this org DB |
| `AUTH_OTP_EXPIRED` | 400 | `expires_at` passed |
| `AUTH_OTP_ALREADY_USED` | 400 | `consumed_at` set (replay) |
| `AUTH_OTP_MAX_ATTEMPTS` | 429 | Too many failed attempts on this challenge |
| `AUTH_OTP_INVALID` | 401 | Wrong OTP (attempt incremented) |
| `AUTH_ACCOUNT_DISABLED` | 403 | User `DISABLED` |
| `AUTH_ACCOUNT_LOCKED` | 403 | User `LOCKED` |
| `AUTH_ACCOUNT_NOT_AVAILABLE` | 403 | Soft-deleted or policy-blocked |
| `AUTH_CUSTOMER_ACCESS_DENIED` | 403 | User exists but not a customer |
| `AUTH_PHONE_ALREADY_REGISTERED` | 409 | Race: unique violation on create |
| `AUTH_TENANT_REQUIRED` | 500 | Missing tenant context |
| `INTERNAL_ERROR` | 500 | Unexpected |

#### 18.5.10 Tests required (AUTH-3b � before implementation done)

| # | Case |
|---|------|
| 1 | Correct OTP + new user ? `registration`, user ACTIVE, CUSTOMER role |
| 2 | Correct OTP + existing ACTIVE user ? `login`, no duplicate user |
| 3 | Wrong OTP ? `attempt_count` +1, 401 |
| 4 | Max attempts exhausted ? 429 |
| 5 | Expired challenge ? 400 |
| 6 | Consumed challenge replay ? 400 |
| 7 | DISABLED / LOCKED user ? 403 |
| 8 | Staff-only user (no CUSTOMER) ? 403 |
| 9 | Optional phone mismatch ? 400 |
| 10 | Tenant isolation: challenge in org A not valid when tenant B |
| 11 | Concurrent verify: only one succeeds |
| 12 | JWT claims include org id/slug/sub/roles; 15m exp (unit) |
| 13 | Refresh token returned; DB stores hash only |
| 14 | Transaction rollback on failure leaves challenge unconsumed (where applicable) |

---

### 18.11 Token and session design (AUTH-3b � design only)

> **Not implemented until AUTH-3b code approval.** Separate org JWT boundary (�12.4.12).

#### Access JWT (15 minutes � approved)

| Claim | Value |
|-------|--------|
| `sub` | Organization `users.id` (UUID) |
| `organizationId` | Platform org UUID from `req.tenant` |
| `organizationSlug` | e.g. `dan-cafe` |
| `roles` | string[] � role keys (`CUSTOMER`, �) |
| `iss` | Config: `ORG_JWT_ISSUER` (e.g. `dan-cafe-org`) |
| `aud` | Config: `ORG_JWT_AUDIENCE` (e.g. `dan-cafe-customer-api`) |
| `iat` / `exp` | **`exp - iat = 900` seconds (15 minutes)** |

Middleware (future): reject if JWT org claims ? tenant resolved on request.

#### Refresh token

| Aspect | Recommendation |
|--------|----------------|
| **Format** | 32+ bytes cryptographically random, base64url opaque string |
| **Storage** | SHA-256 or HMAC hash in `refresh_tokens.token_hash` (pepper optional `REFRESH_TOKEN_PEPPER`) |
| **Lifetime** | **30 days** sliding from issuance � balances mobile UX (infrequent app opens) vs theft window; align with industry mobile sessions |
| **Family** | New UUID `token_family_id` per login; preserved across rotation |
| **Rotation** | On refresh endpoint (later): mark old `consumed_at`, insert new row, same family |
| **Reuse detection** | Presenting consumed refresh token ? revoke all tokens in `token_family_id` |
| **Revocation** | Logout sets `revoked_at`; admin disable user revokes all for `user_id` |
| **`auth_method`** | `OTP` for this flow |

**Mobile note:** 30-day refresh with rotation allows silent refresh of 15-minute access tokens without re-entering OTP; user re-authenticates with OTP when refresh expires or logout.

#### Environment (add at AUTH-3b implementation)

| Variable | Purpose |
|----------|---------|
| `ORG_JWT_SECRET` | Sign access JWT (org boundary) |
| `ORG_JWT_ISSUER` | `iss` claim |
| `ORG_JWT_AUDIENCE` | `aud` claim |
| `ORG_JWT_ACCESS_TTL_SECONDS` | Default **900** |
| `REFRESH_TOKEN_TTL_SECONDS` | Default **2592000** (30d) |
| `REFRESH_TOKEN_PEPPER` | Optional hash pepper |

---

### 18.12 AUTH-3b decisions requiring approval

| # | Topic | Recommendation |
|---|--------|----------------|
| 1 | Request shape | **`challengeId` + `otp` required**; optional `phone` cross-check |
| 2 | New user status | **`ACTIVE` immediately** after OTP |
| 3 | Soft-deleted phone | **403**, do not auto-recreate |
| 4 | Staff user on customer OTP | **403** if no CUSTOMER role |
| 5 | Refresh TTL | **30 days** |
| 6 | Refresh rotation | **On each refresh** (when built) |
| 7 | Response `flow` field | **`registration` \| `login`** |
| 8 | Wrong OTP HTTP | **401** `AUTH_OTP_INVALID` |
| 9 | Challenge not found | **404** (not 400) |
| 10 | Link `otp_challenges.user_id` on register | **Optional** � skip V1 |

---


### 18.14 AUTH-3b implementation (API #2 — verify)

> **Status:** **Implemented** (2026-10-05). Token **refresh** / logout / `/me` remain **PLANNED**.

| Component | Path |
|-----------|------|
| Route | `src/routes/auth.route.ts` → `POST /customer/otp/verify` |
| Controller | `src/auth/customer/verifyOtp.controller.ts` |
| Service | `src/auth/customer/verifyOtp.service.ts` |
| Public user DTO | `src/auth/customer/publicUser.ts` |
| Access JWT | `src/auth/jwt/orgJwt.config.ts`, `signOrgAccessToken.ts` |
| Refresh token | `src/auth/refresh/generateRefreshToken.ts`, `refreshToken.config.ts` |
| Tests | `src/auth/customer/verifyOtp.service.test.ts` |
| OpenAPI | `swagger.json` — `verifyCustomerOtp`, `requestCustomerOtp` |

**Request:** `{ "challengeId": "<uuid>", "otp": "123456" }` — optional `phone` must match challenge.

**Transaction:** Prisma `$transaction` with parameterized `SELECT ... FROM otp_challenges WHERE id = $1 FOR UPDATE` (§18.5.4). Wrong OTP increments `attempt_count` inside the same transaction; success sets `consumed_at`, resolves user, inserts `refresh_tokens` (hash only).

**Registration:** no active user for challenge phone → `users` **ACTIVE**, `phone_verified_at`, `user_roles` **CUSTOMER**, `flow: registration`.

**Login:** existing user → status rules (§18.5.6–18.5.7); `PENDING_VERIFICATION` → **ACTIVE**; soft-deleted → **403**; staff-only → **403**; updates `phone_verified_at` / `last_login_at`; `flow: login`. Unique race on create → retry login path or **409**.

**Access JWT:** `sub`, `organizationId`, `organizationSlug`, `roles[]`, `iss`, `aud`, **900s** TTL — env `ORG_JWT_SECRET` (required), optional issuer/audience/TTL overrides.

**Refresh:** 32-byte opaque token to client; **SHA-256/HMAC hash** in DB; new `token_family_id`; **30d** expiry; `auth_method` **OTP** — rotation via future refresh endpoint.

**Success (200):** `{ success, message, data: { flow, user, roles, accessToken, refreshToken, accessTokenExpiresIn: 900 } }`.

**Errors:** §18.5.9 (implemented in `AuthError` + controller).

**Env:** `.env.example` — `ORG_JWT_*`, `REFRESH_TOKEN_TTL_SECONDS`, optional `REFRESH_TOKEN_PEPPER`.

---

### 18.13 AUTH-3b documentation status

| Item | Status |
|------|--------|
| API #1 OTP request | **Implemented** (�18.10) |
| API #2 OTP verify | **Implemented** (§18.14) � this section |
| JWT / refresh issuance (verify) | **Implemented** (access + refresh row; rotation endpoint PLANNED) � �18.11 |
| `/api/auth/token/refresh` | **PLANNED** (separate slice) |

### 18.6 Environment variables (planned for implementation)

| Variable | Purpose |
|----------|---------|
| `OTP_PEPPER` | Server secret for OTP HMAC (required prod) |
| `DEVELOPER_OTP_ENABLED` | `true` allows Developer OTP on this server (18.4.10); default off |
| `DEFAULT_PHONE_REGION` | Default `SA` for parsing national numbers |
| `ORG_JWT_SECRET` | Sign org access JWT (API #2) |
| `ORG_JWT_ISSUER` / `ORG_JWT_AUDIENCE` | JWT `iss` / `aud` |
| `ORG_JWT_ACCESS_TTL_SECONDS` | Default **900** (15m) |
| `REFRESH_TOKEN_TTL_SECONDS` | Default **2592000** (30d) |
| `REFRESH_TOKEN_PEPPER` | Optional refresh hash pepper |
| `OTP_RESEND_COOLDOWN_SECONDS` | Optional override (default 60) |
| `OTP_PHONE_HOURLY_LIMIT` | Optional override (default 5) |
| `OTP_IP_HOURLY_LIMIT` | Optional override (default 20) |

Document in `.env.example` when AUTH-3 is **implemented** (not required for this planning-only step unless we add placeholders � user said document additions; I'll note in section 18.6 only, optional add to .env.example as commented placeholders).

---

### 18.7 Decisions requiring approval (AUTH-3)

| # | Topic | Recommendation |
|---|--------|----------------|
| 1 | Unified purpose | **`LOGIN` only** for customer OTP |
| 2 | OTP length | **6 digits** |
| 3 | Resend cooldown | **60 seconds** |
| 4 | Phone hourly limit | **5** / hour |
| 5 | IP hourly limit | **20** / hour |
| 6 | Include `challengeId` in response | **Yes** |
| 7 | Dev gate | Replaced by Developer OTP (18.4.10) |
| 8 | Supersede strategy | Mark old challenges **`consumed_at`** |
| 9 | Success HTTP status | **200** (not 202) |
| 10 | SA mobile-only validation | **Recommended** � reject landlines |

---

### 18.8 Documentation / implementation sequence update

| Step | Content |
|------|---------|
| **AUTH-3a** | **Done** � API #1 (�18.10) |
| **AUTH-3b (doc)** | **Done** � API #2 design (�18.5�18.12) |
| **AUTH-3b (code)** | **Done** — API #2 verify + JWT + refresh row (§18.14) |
| **AUTH-4** | Staff login (unchanged roadmap) |

Update **�8 Current APIs** when API #1 is implemented (not in this planning task).


### 18.10 AUTH-3a implementation (API #1)

> **Status:** **Implemented** (2026-10-04). API #2 verify **designed** (�18.5�18.12) � **not implemented**.

| Component | Path |
|-----------|------|
| Route | `src/routes/auth.route.ts` |
| Controller | `src/auth/customer/requestOtp.controller.ts` |
| Service | `src/auth/customer/requestOtp.service.ts` |
| Phone | `src/auth/phone/normalizePhone.ts`, `phoneRegion.ts` (`libphonenumber-js`) |
| OTP | `src/auth/otp/generate.ts`, `hash.ts` (HMAC-SHA256 + `OTP_PEPPER`), `config.ts` |
| SMS | `src/auth/sms/SmsProvider.ts`, `productionSmsProviderGate.ts`, `smsProviderFactory.ts` |
| Errors | `src/auth/errors.ts` |
| Tests | `src/auth/customer/requestOtp.service.test.ts` |

**Env (see `.env.example`):** `OTP_PEPPER` (required, min 16), `DEVELOPER_OTP_ENABLED`, `DEFAULT_PHONE_REGION`, optional limit overrides, `OTP_ALLOWED_COUNTRIES`, `SMS_PROVIDER`, `dan_cafe_otp_Service_token`, `TAQNYAT_SENDER`, `TAQNYAT_USE_TEMPLATES`, `TAQNYAT_OTP_TEMPLATE_AR`, `TAQNYAT_OTP_TEMPLATE_EN`, `TAQNYAT_OTP_TEMPLATE_VARIABLE`.

**Taqnyat SMS (`src/modules/auth/sms/taqnyatSmsProvider.ts`):**

- `SMS_PROVIDER=taqnyat` sends the backend-generated OTP through `POST https://api.taqnyat.sa/v1/messages`.
- With `SMS_PROVIDER` unset or `none`, requests return `AUTH_SMS_UNAVAILABLE`.
- The optional `Accept-Language` request header selects the SMS language: `ar` or `en`, including regional forms such as `en-US`. Arabic is used when it is missing or unsupported. A resend uses the language of that request.
- The client-approved wording is in `src/modules/auth/sms/otpMessageTemplates.ts`. By default it is sent as plain message text.
- `TAQNYAT_USE_TEMPLATES=true` sends the template registered with Taqnyat by name, with the OTP as its variable. Enable it only when both templates are active for `TAQNYAT_SENDER`. All three `TAQNYAT_OTP_TEMPLATE_*` settings are then required; if one is missing, requests return `AUTH_SMS_UNAVAILABLE`. Template errors are logged with reason `TEMPLATE_REJECTED`, and plain text is never sent as a fallback.
- `OTP_ALLOWED_COUNTRIES` (for example `SA,PK`) limits OTP requests by country. Unset means no country restriction. Other countries get `AUTH_INVALID_PHONE`.
- Every delivery failure returns `AUTH_SMS_UNAVAILABLE` (503) and invalidates the code. The cause is logged as `otp_sms_failed` with a `reason`; codes, tokens, and phone numbers are not logged.
- Requests are never retried automatically, and a per-phone PostgreSQL advisory lock stops parallel requests from sending duplicate SMS.
- Failed verify attempts are committed before the error is returned, so the 5-attempt limit is enforced.

**Error codes (API #1):** `VALIDATION_ERROR` (400), `AUTH_INVALID_PHONE` (400), `AUTH_OTP_RESEND_TOO_SOON` (429), `AUTH_OTP_RATE_LIMITED` (429), `AUTH_SMS_UNAVAILABLE` (503), `AUTH_TENANT_REQUIRED` (500), `INTERNAL_ERROR` (500).



## 19. AUTH-4 — Token refresh (IMPLEMENTED)

> **Status:** Implemented 2026-10-06. Logout and `/me` remain PLANNED.

### 19.1 Endpoint

| Method | Path | Tenant |
|--------|------|--------|
| `POST` | `/api/auth/token/refresh` | **Required** (`req.tenant.organizationPrisma`) |

**Request:** `{ "refreshToken": "<opaque>" }`

**Success `200`:**

```json
{
  "success": true,
  "message": "Token refreshed successfully",
  "data": {
    "accessToken": "...",
    "refreshToken": "...",
    "accessTokenExpiresIn": 900
  }
}
```

### 19.2 Validation and rotation

- Hash raw token with existing refresh hash strategy; lookup in **current org DB** only.
- Transaction + `SELECT ... FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`.
- Reject: missing/unknown hash (`AUTH_REFRESH_INVALID` 401), expired (`AUTH_REFRESH_EXPIRED`), revoked (`AUTH_REFRESH_REVOKED`), account not eligible (403 codes).
- **Rotation:** mark old row `consumed_at`, set `replaced_by_token_id`, insert new row with **same `token_family_id`**, new hash, **`expires_at = now + 30 days`** (sliding lifetime per refresh).
- New access JWT via existing org JWT signer (15m TTL, current roles from DB).

### 19.3 Reuse detection

If `consumed_at` is already set when presented: **revoke entire `token_family_id`** (`revoked_at`) and return **`AUTH_REFRESH_REUSED` (401)** — customer must OTP login again.

Concurrent double-refresh with the same token: first wins; second hits consumed path → reuse detection (Flutter must serialize refresh calls).

### 19.4 Flutter client contract (documentation only)

- Store access + refresh tokens securely (Keychain/Keystore).
- Attach access token as `Authorization: Bearer` on API calls.
- On protected API **401** (access expired): call **`POST /api/auth/token/refresh` once**, replace **both** stored tokens, retry original request.
- Use a single in-flight refresh (mutex) — no parallel refresh calls.
- If refresh fails with reuse/revoked/expired: clear tokens and navigate to phone OTP login.

### 19.5 Errors

| Code | HTTP |
|------|------|
| `VALIDATION_ERROR` | 400 |
| `AUTH_REFRESH_INVALID` | 401 |
| `AUTH_REFRESH_EXPIRED` | 401 |
| `AUTH_REFRESH_REVOKED` | 401 |
| `AUTH_REFRESH_REUSED` | 401 |
| `AUTH_ACCOUNT_*` / `AUTH_CUSTOMER_ACCESS_DENIED` | 403 |
| `AUTH_TENANT_REQUIRED` | 500 |

### 19.6 Implementation map

| Component | Path |
|-----------|------|
| Service | `src/auth/token/refreshToken.service.ts` |
| Controller | `src/auth/token/refreshToken.controller.ts` |
| Session rules | `src/auth/session/assertCustomerSessionUser.ts` |
| Tests | `src/auth/token/refreshToken.service.test.ts` |
| OpenAPI | `swagger.json` v1.4.0 — `refreshAccessToken` |

---


## 20. AUTH-5 — Protected customer session (IMPLEMENTED)

### 20.1 Organization access JWT middleware

`orgAccessJwtMiddleware` (`src/auth/jwt/orgAccessJwt.middleware.ts`) — reusable on protected customer routes.

- Reads `Authorization: Bearer <accessToken>`
- Verifies signature, `iss`, `aud`, expiry via `verifyOrgAccessToken`
- Ensures JWT `organizationId` + `organizationSlug` match `req.tenant`
- Sets `req.orgAccessAuth` (user id + informational JWT roles)
- **Expired token:** `401` + `AUTH_ACCESS_TOKEN_EXPIRED` (Flutter refresh trigger)

### 20.2 `GET /api/auth/me`

Bearer + tenant → load user + **current roles from DB** (not JWT alone) → safe customer DTO incl. `phoneVerifiedAt`.

### 20.3 `POST /api/auth/logout`

Bearer + `{ refreshToken }` → hash → lock row → must belong to authenticated user → **revoke entire `token_family_id`** for that refresh token.

**Session scope:** one OTP login = one family = one device/session chain. Logout revokes **that family only**; other families (other devices) stay valid.

Idempotent: if family already revoked → `200` with `alreadyRevoked` semantics in message.

### 20.4 Flutter contract (doc)

After logout success: delete local access + refresh tokens; navigate to phone OTP login.

Protected calls: Bearer access token. On `AUTH_ACCESS_TOKEN_EXPIRED`: single refresh, replace both tokens, retry. On refresh/logout failure: clear tokens → OTP login.

---


## 21. BRANCH-1 — Branch foundation (IMPLEMENTED)

### 21.1 Schema (organization DB)

- **`branches`** — per-org locations; no `organizationId` (tenant DB boundary).
- **`branch_opening_hours`** — one row per `(branch_id, day_of_week)`; `day_of_week` **0=Sunday … 6=Saturday**.
- **`BranchStatus`:** `ACTIVE` | `INACTIVE` — customer APIs expose **ACTIVE** only.

### 21.2 Customer APIs

| Method | Path | Auth | Tenant |
|--------|------|------|--------|
| `GET` | `/api/branches` | None | Required |
| `GET` | `/api/branches/:id` | None | Required |

Ordering: `sortOrder ASC`, `nameEn ASC`, `createdAt ASC`. Responses include `latitude`/`longitude` for client-side distance (no server geospatial sort in V1).

### 21.3 Seed

Roles always seeded. Branches **not** seeded by default. Optional **`ORGANIZATION_SEED_DEV_BRANCHES=true`** inserts **`DEV-SAMPLE-01`** (clearly marked development-only, not real Dan Cafe data).

### 21.4 Deferred

Admin branch CRUD (`POST/PUT/DELETE /api/admin/branches`) until admin authorization middleware is wired to those routes (AUTH-6 provides staff login + role/branch foundation).

### 21.5 Migration

`20261006030000_add_branches` — applied via `npm run prisma:deploy:organization`.

---

## 22. AUTH-6 — Organization staff/admin authentication (IMPLEMENTED)

> **Scope:** Organization DB only. **Not** platform super-admin auth. Admin + branch staff share one future React portal; UI is gated by **roles** and **`staff_branch_assignments`**.

### 22.1 Schema

| Table | Purpose |
|-------|---------|
| **`staff_branch_assignments`** | Many-to-many `users` ↔ `branches`; unique `(user_id, branch_id)`; FK cascade |

`RefreshTokenAuthMethod.PASSWORD` already existed in AUTH-2 migration; staff login sets `auth_method = PASSWORD`.

### 22.2 Staff login & session

| Method | Path | Notes |
|--------|------|-------|
| `POST` | `/api/auth/staff/login` | Email + password; EMPLOYEE / MANAGER / ADMIN only |
| `GET` | `/api/auth/staff/me` | Bearer; DB roles + branch assignments |
| `POST` | `/api/auth/token/refresh` | Shared; validates by stored `auth_method` (OTP vs PASSWORD) |
| `POST` | `/api/auth/logout` | Shared; revokes presented refresh **family** only |

Access JWT: same org infrastructure (`sub`, `organizationId`, `organizationSlug`, `roles[]`, 15m default).

Password: **bcrypt** (cost 12). Failed attempts use `failed_password_attempts` + `password_locked_until` (5 failures → 15m lock). Generic **`AUTH_INVALID_CREDENTIALS`** (401) — no email enumeration.

### 22.3 Authorization rules

| Role | Branch access |
|------|----------------|
| **ADMIN** | Organization-wide; `/staff/me` **`branches`** may be empty |
| **MANAGER / EMPLOYEE** | Only branches in **`staff_branch_assignments`** |
| **CUSTOMER** | No staff login; no staff middleware |

Helpers: `requireStaffMiddleware`, `requireOrganizationAdminMiddleware`, `requireRoleMiddleware`, `userCanAccessBranch` / `assertBranchAccess` (`src/auth/authorization/`).

### 22.4 First admin bootstrap

Optional env (idempotent): `ORGANIZATION_ADMIN_EMAIL`, `ORGANIZATION_ADMIN_PASSWORD` (min 12 chars), `ORGANIZATION_ADMIN_FULL_NAME`. Creates ADMIN user if email absent; **never** overwrites existing password. Production: provision via controlled ops, not public API. **No** staff self-registration endpoint.

### 22.5 Migration & tests

- Migration: **`20261006040000_add_staff_branch_assignments`**
- Swagger: **v1.7.0** (`StaffAuth` tag)
- Tests: staff login, lockout, `/staff/me`, branch access, staff refresh + rotation; customer OTP/refresh tests unchanged

### 22.6 Security

- No plaintext passwords stored or logged.
- Customer OTP auth path unchanged.
- Platform JWT must not access org staff routes.

---

## 23. BRANCH-2 — Protected branch management (IMPLEMENTED)

### 23.1 Customer vs management

| Audience | List | Detail | Create | Update | Status |
|----------|------|--------|--------|--------|--------|
| Customer | `GET /api/branches` ACTIVE only | `GET /api/branches/:id` ACTIVE only | — | — | — |
| ADMIN | `GET /api/admin/branches` all statuses | — | `POST /api/admin/branches` | `PUT /api/admin/branches/:id` any | `PATCH .../status` |
| MANAGER | assigned only | — | denied | assigned only (operational fields) | denied |
| EMPLOYEE | denied | — | denied | denied | denied |

All `/api/admin/branches/*` routes: **tenant** + **Bearer org JWT** + **DB staff roles/assignments** (AUTH-6).

### 23.2 MANAGER update scope

Managers **may** update: names, descriptions, phone, email, addresses, cities, coordinates, timezone, `isPickupEnabled`, `openingHours`.

Managers **may not** update: `code`, `status`, `sortOrder` (403 if sent).

### 23.3 Opening hours

Validated on create/update: unique `dayOfWeek` 0–6, closed days without times, same-day `openTime < closeTime`, **no overnight** hours. Replaced transactionally on update (`deleteMany` + `createMany` within `$transaction`).

### 23.4 Lifecycle

No **DELETE** endpoint. **`PATCH /api/admin/branches/:id/status`** sets ACTIVE/INACTIVE; inactive branches remain in admin list but are excluded from customer APIs (BRANCH-1).

### 23.5 Errors

`BRANCH_NOT_FOUND`, `BRANCH_CODE_ALREADY_EXISTS`, `BRANCH_FORBIDDEN`, `BRANCH_INVALID_OPENING_HOURS`, `VALIDATION_ERROR`, plus auth errors from middleware.

### 23.6 Swagger & tests

OpenAPI **v1.8.0** (`AdminBranches` tag). Service tests cover ADMIN/MANAGER/EMPLOYEE rules, validation, transactions, customer ACTIVE filter.

---

## 24. MENU-1 — Master menu categories + products (IMPLEMENTED)

### 24.1 Architecture

Organization-wide **master menu** in the tenant DB: **`categories`** → **`products`**. No `branchId` on products; branch offering deferred to **MENU-2 `branch_products`**.

| Table | Notes |
|-------|--------|
| `categories` | Unique `code`; bilingual names; optional `imageUrl`; `isActive`; `sortOrder` |
| `products` | FK `category_id`; unique `code`; **`price DECIMAL(10,2)`**; no float; optional `imageUrl`; `isActive` |

**Images (V1):** DB stores **`imageUrl` reference only** — no upload/binary storage. Production will use planned private object storage; URL/reference stored in DB.

### 24.2 Lifecycle

No **DELETE** APIs. Deactivate via **`PATCH .../status`** with `{ "isActive": false }`. Inactive categories/products remain in DB; products are **not** deleted when a category is deactivated. Future customer menu requires category + product + branch offer active.

### 24.3 Admin APIs

**Categories:** `GET/POST /api/admin/categories`, `PUT /api/admin/categories/:id`, `PATCH .../status`  
**Products:** `GET /api/admin/products` (filters: `categoryId`, `isActive`, `search`), `GET /api/admin/products/:id`, `POST`, `PUT`, `PATCH .../status`

**Permissions:** **ADMIN** full write. **MANAGER** read-only (list/get). **EMPLOYEE** denied. Tenant + Bearer org JWT + DB roles.

New products must reference an **active** category.

### 24.4 Migration & seed

Migration: **`20261006050000_add_menu_categories_products`**. Default seed does **not** create menu data. Optional **`ORGANIZATION_SEED_DEV_MENU=true`** documented for fake dev-only samples (not implemented unless needed — env documented in `.env.example`).

### 24.5 Future MENU-2

Master `isActive` is necessary but not sufficient for branch menus; **`branch_products`** will control per-branch availability (and later branch-specific pricing if approved).

---

## 25. MENU-2 — Branch product offering + customer menu (IMPLEMENTED)

### 25.1 `branch_products`

| Field | Meaning |
|-------|---------|
| `branch_id` + `product_id` | Unique offering association |
| `is_available` | Temporary availability within an offered product |

**Semantics:** No row → **not offered** at branch. Row + `is_available=true` → customer menu eligible (if master active). Row + `is_available=false` → offered but **hidden** from customer menu (admin list shows offered). Master `products.is_active` / `categories.is_active` **override** — inactive master never appears to customers; associations are **not** auto-deleted.

**Pricing (V1):** Customer and admin product payloads use **master `products.price`** only (no branch-specific pricing).

### 25.2 Admin APIs

| Method | Path | Access |
|--------|------|--------|
| `GET` | `/api/admin/branches/:branchId/products` | ADMIN any branch; MANAGER assigned |
| `PUT` | `/api/admin/branches/:branchId/products/:productId` | Same; body `{ isOffered, isAvailable? }` |

New offers require **active** product + category. `isOffered=false` **deletes** the association row only (not master product).

### 25.3 Customer API

`GET /api/branches/:branchId/menu` — tenant required, no auth. **ACTIVE** branch only (else 404). Returns categories with products meeting all visibility rules; **empty categories omitted**. Sort: category/product `sortOrder`, `nameEn`, `createdAt`.

### 25.4 Migration

`20261006060000_add_branch_products`

### 25.5 Future

`branch_products` reserved for MENU-2+ inventory integration; branch-specific pricing deferred.

---

## 26. STAFF-1 — Admin staff management (IMPLEMENTED)

> **Scope:** Organization DB only. **ADMIN-only** HTTP APIs to provision **MANAGER** and **EMPLOYEE** accounts and manage branch assignments. **CUSTOMER** users are excluded from list/get. **ADMIN** accounts are **not** creatable or promotable through these APIs (bootstrap/env provisioning remains the protected path for initial ADMIN).

### 26.1 Architecture

| Layer | Location |
|-------|----------|
| Routes | `src/routes/admin/staff.route.ts` → mounted at `/api/admin/staff` |
| Controller | `src/controller/admin/staff/staff.controller.ts` |
| Joi | `src/schema/staff/staff.schema.ts` |
| Service | `src/modules/staff/staff.service.ts`, `errors.ts`, `staff.dto.ts` |

Middleware chain on every endpoint: **`tenantResolverMiddleware`** (global) → **`orgAccessJwtMiddleware`** → **`requireOrganizationAdminMiddleware`** (loads DB roles via `assertStaffSessionUser`).

### 26.2 Endpoints

| Method | Path | Body / query | Notes |
|--------|------|--------------|-------|
| `GET` | `/api/admin/staff` | `?role=`, `?status=ACTIVE\|INACTIVE`, `?search=` | Lists ADMIN, MANAGER, EMPLOYEE; excludes CUSTOMER-only users |
| `GET` | `/api/admin/staff/:staffId` | — | Staff resource only; CUSTOMER → **404** |
| `POST` | `/api/admin/staff` | `fullName`, `email`, `password`, `role` (`MANAGER`\|`EMPLOYEE`), `branchIds[]` | Transactional user + role + `staff_branch_assignments` |
| `PUT` | `/api/admin/staff/:staffId` | `fullName`, `email` optional | **No** password, role, or branch changes |
| `PATCH` | `/api/admin/staff/:staffId/status` | `{ "status": "ACTIVE" \| "INACTIVE" }` | API `INACTIVE` → DB `DISABLED` |
| `PUT` | `/api/admin/staff/:staffId/branches` | `{ "branchIds": [...] }` | **Replaces** full assignment set; MANAGER/EMPLOYEE only |

Development tenant header: **`X-Organization-Slug: dan-cafe`** (production: hostname resolution unchanged). Never accept `organizationId` / slug from JSON body for tenant selection.

### 26.3 Business rules

- **Roles on create:** `MANAGER` or `EMPLOYEE` only — reject `ADMIN`, `CUSTOMER`, unknown strings (Joi + service).
- **Branches:** At least one UUID branch required on create and on branch replace for MANAGER/EMPLOYEE; all IDs must exist in the **current organization** DB. Assignments use **`staff_branch_assignments`** only (no `branchId` on `users`).
- **Password:** Hashed with existing staff auth **`hashPassword`** (bcrypt); **never** returned in API responses (`password`, `passwordHash` omitted).
- **Duplicate email:** **409** `STAFF_EMAIL_ALREADY_EXISTS` (safe conflict message).
- **Privilege escalation:** No role change via `PUT` profile or branch endpoint; no `PATCH .../role` in V1.
- **ADMIN branch PUT:** Rejected — organization admins are not branch-assigned through this API.

### 26.4 Status and sessions

| Mechanism | Behavior |
|-----------|----------|
| **Staff login** | Non-`ACTIVE` users (including `DISABLED`) cannot log in (`staffLogin.service`). |
| **Refresh** | Password refresh path re-validates staff session (`assertStaffSessionUser`). |
| **Access JWT alone** | `orgAccessJwtMiddleware` verifies signature + tenant match only — **does not** re-read user status. |
| **Staff/admin protected routes** | Any route using **`requireStaffMiddleware`** / **`requireOrganizationAdminMiddleware`** / **`requireRoleMiddleware`** reloads the user from DB and denies **`DISABLED`** with **403** `AUTH_ACCOUNT_DISABLED`. Admin staff management uses this chain, so **inactive staff cannot call `/api/admin/staff*`** even with a not-yet-expired access token. |

Customer JWT routes that only use `orgAccessJwtMiddleware` without a session reload are unchanged by this feature.

### 26.5 Errors (representative)

`STAFF_EMAIL_ALREADY_EXISTS`, `STAFF_NOT_FOUND`, `STAFF_INVALID_ROLE`, `STAFF_BRANCH_REQUIRED`, `STAFF_BRANCH_NOT_FOUND`, `STAFF_FORBIDDEN`, plus `VALIDATION_ERROR`, `AUTH_*` from middleware.

### 26.6 Swagger & tests

- OpenAPI **v1.11.0** — tag **`AdminStaff`**, bearer + organization slug header documented.
- Automated tests: `src/modules/staff/staff.service.test.ts`, `src/schema/staff/staff.schema.test.ts` (RBAC, tenant branches, no password leak, CUSTOMER exclusion).

### 26.7 Database

**No migration** — uses existing `users`, `roles`, `user_roles`, `staff_branch_assignments`, `branches`.

---

## 27. OpenAPI — Multi-surface Swagger (IMPLEMENTED)

> **Scope:** Documentation organization only. **No** changes to HTTP URLs, controllers, services, auth, RBAC, tenant resolution, or database.

### 27.1 Why separated

As API count grows, Customer mobile and organization ERP must **not** share one mixed Swagger document. Each audience gets a focused contract; **authorization remains backend RBAC** — Swagger grouping does not grant access.

### 27.2 Surfaces

| Surface | Users / client | Spec | Notes |
|---------|----------------|------|-------|
| **Customer** | Flutter customer app | `/api-docs/customer.json` | OTP auth, branches, menu; future cart/orders/loyalty |
| **ERP** | Organization **ADMIN**, **MANAGER**, **EMPLOYEE** | `/api-docs/erp.json` | Staff login, admin branches/menu/staff; future operational modules |

### 27.3 Shared documentation policy

Endpoints used by multiple clients (e.g. **`POST /api/auth/token/refresh`**, **`POST /api/auth/logout`**) may appear in **both** Customer and ERP specs. Implementation is **single**; components are **pruned per surface** from the master document.

### 27.4 Maintainer workflow

1. Edit **`src/swagger/source/openapi.master.json`** when adding/changing routes.
2. Assign each path in **`src/swagger/surfacePathRegistry.ts`**.
3. Run **`npm run openapi:sync`** → updates `swagger/customer.openapi.json`, `swagger/erp.openapi.json`, and root **`swagger.json`** (Customer).

### 27.5 Swagger UI

`src/swagger/swaggerUi.ts` mounts **`/api-docs`** with `swaggerOptions.urls` — dropdown labels **Customer** and **ERP** (multi-spec Swagger UI pattern).

Tests: `src/swagger/openApiSurfaces.test.ts`.

---

## 28. BRANCH-3 — Customer branch distance (IMPLEMENTED)

> **Scope:** Customer **`GET /api/branches`** only. No new endpoints. No storage of customer GPS.

### 28.1 Flutter flow

1. App requests location permission and reads latitude/longitude.
2. **`GET /api/branches?latitude=&longitude=`** returns ACTIVE branches with **`distanceKm`**, sorted **nearest first** (first item = suggested default pickup branch).
3. Customer may **manually change** branch on the pickup screen.
4. **`GET /api/branches/{branchId}/menu`** uses the selected branch (unchanged MENU-2 rules).

If permission is denied or GPS unavailable, call **`GET /api/branches`** without coordinates — **legacy ordering** (`sortOrder`, `nameEn`, `createdAt`).

### 28.2 Query validation (Joi)

| Rule | Behavior |
|------|----------|
| Neither coordinate | Allowed — no distance fields |
| Both latitude & longitude | Allowed — numbers in WGS84 ranges |
| One without the other | **400** `VALIDATION_ERROR` |
| Out of range | **400** |

Schema: `listCustomerBranchesQuerySchema` in `src/schema/branches/branches.schema.ts`.

### 28.3 Distance & sorting

- **Haversine** great-circle distance via `src/utils/geo.utils.ts` (`haversineDistanceKm`, `roundDistanceKm` to 2 d.p.).
- Branches with **invalid/missing** coordinates (runtime guard; DB requires decimals today) sort **after** geo-ranked branches with **`distanceKm: null`**.
- Equal distances: **`sortOrder` → `nameEn` → `createdAt` → `id`**.

### 28.4 Privacy

Customer coordinates are **request-only** — not logged, not stored in PostgreSQL, not added to JWT or customer profile.

### 28.5 OpenAPI

Customer surface only (`openapi.master.json` v1.13.0). Run **`npm run openapi:sync`** after master edits.

---

---

## 29. ORDERS V1 � FINALIZED DESIGN / IMPLEMENTATION PLAN

> **Status:** **Phase A + Phase B + Stock V1 — CURRENT IMPLEMENTATION** (2026-10-14). **NOT IMPLEMENTED:** real payment/refunds, fulfillment PATCH beyond accept, timeout worker/cron, stock reservations.  
> **Last design update:** 2026-10-13 (client-confirmed business rules)  
> **Scope:** Customer **pickup** orders (single branch per order). **No delivery.**

This section aligns with the **current** backend: organization DB per tenant (`req.tenant.organizationPrisma`), `users` / `branches` / `products` / `branch_products`, staff RBAC (`ADMIN`, `MANAGER`, `EMPLOYEE`, `CUSTOMER`), `staff_branch_assignments` + `assertBranchAccess`, Joi + service modules, `$transaction` patterns, and multi-surface OpenAPI (`openapi.master.json` + `surfacePathRegistry.ts`).

**Documentation labels used in this section**

| Label | Meaning |
|-------|---------|
| **CURRENT IMPLEMENTATION** | Exists in Prisma/code today |
| **APPROVED BUSINESS RULE** | Client confirmed |
| **APPROVED DESIGN � NOT IMPLEMENTED** | Approved architecture; no migration yet |
| **TEMPORARY DEVELOPMENT BEHAVIOR** | Intentional dev-only shortcut until payment provider |
| **DEFERRED UNTIL PAYMENT PROVIDER** | Do not fake gateways, webhooks, or refunds |
| **IMPLEMENTED (Stock V1 — §30)** | Numeric `branch_product_stock` + ERP APIs + order consume |

---

### 29.1 Product goals (V1)

**APPROVED BUSINESS RULE � future production (high level):**

1. Customer selects **ACTIVE** branch with pickup enabled.
2. Browse authoritative menu (`GET /api/branches/{branchId}/menu`).
3. Build cart client-side; submit create order with pickup time and lines (`productId`, `quantity` only � **no prices**).
4. Backend validates branch, pickup window, catalog availability (and **future:** numeric stock � �29.31).
5. **Future production:** customer pays **in mobile app** via **real payment provider** (provider **DEFERRED**).
6. On verified payment success ? order becomes actionable at branch ? **10-minute** accept/decline window (�29.25).
7. On branch **accept** ? fulfillment progression (`CONFIRMED` ? `PREPARING` ? `READY` ? `COMPLETED`).
8. Staff ERP: list/detail/accept/decline/status under existing branch-assignment rules (�29.12).

**TEMPORARY DEVELOPMENT BEHAVIOR:** Valid order create ? `payment_status = PAID` immediately (�29.13) so the full operational workflow can be tested without a gateway.

Out of scope V1: delivery, multi-branch split orders, capacity/slot limits, order item modifiers, loyalty at checkout, Socket.IO live updates, fake payment records.

---

### 29.2 Client-confirmed pricing rule (VAT-inclusive)

**APPROVED BUSINESS RULE (2026-10-13 � closes prior question C1):**

- Menu/product **displayed price already includes VAT**.
- The displayed price is the **final customer price**.
- **Do NOT** add VAT on top at checkout.
- **Do NOT** calculate or extract VAT separately on Orders V1.
- **Do NOT** require VAT-rate configuration for Orders V1.
- **Do NOT** block Orders implementation because VAT rate is not configured.

Example: product price **18.00 SAR** ? customer pays **18.00 SAR** total for one unit (not 18.00 + VAT).

**Flutter (future):** informational copy only, e.g. *"All prices include VAT."*

**APPROVED DESIGN � order financial snapshot (minimal):**

| Field | Purpose |
|-------|---------|
| `subtotal_amount_minor` | Sum of line totals (VAT-inclusive); V1 equals total |
| `total_amount_minor` | Amount customer pays (VAT-inclusive), integer minor units |
| `currency_code` | e.g. `SAR` |

**Removed from Orders V1 design:** `vat_rate_bps`, `vat_amount_minor`, `net_amount_minor` � optional reporting may return in a later finance module; not required for Orders V1.

Line math: `line_total_amount_minor = unit_price_amount_minor * quantity` where `unit_price_amount_minor` is snapshot from authoritative `products.price` at create time.

---

### 29.3 Money representation (catalog vs order snapshot)

**CURRENT IMPLEMENTATION:** `products.price` is **`DECIMAL(10,2)`**; API exposes **string** decimals via `formatMoneyValue` / `parseMoneyString` (`src/modules/menu/money.ts`).

**APPROVED DESIGN � orders:** Persist order money as **integer minor units** + `currency_code` � **no floats** on order tables (ADR �12.4.5 scoped to order/payment snapshots).

At order creation: `unit_price_amount_minor = decimalToMinor(products.price)` (e.g. `"18.00"` ? `1800`).

**No branch price override** in current schema � branch price is always master `products.price`.

All order API DTOs expose money as **string** decimal (2 dp) at the HTTP edge, derived from minor units.

---

### 29.4 State model � separate concerns (do not merge into one mega-enum)

**APPROVED DESIGN:** Use **four** distinct concepts:

| Concept | Enum / table | Owns |
|---------|----------------|------|
| **Fulfillment** | `OrderStatus` | Kitchen/pickup lifecycle |
| **Payment** | `PaymentStatus` | Gateway/settlement lifecycle |
| **Branch intake** | `BranchAcceptanceStatus` | 10-minute accept/decline/timeout |
| **Cancellation review** | `CancellationRequestStatus` on **`order_cancellation_requests`** | Post�3-minute customer request workflow |

Do **not** encode branch timeout or cancellation review inside `PaymentStatus`.

#### 29.4.1 `OrderStatus` (fulfillment)

| Value | Meaning |
|-------|---------|
| `PENDING` | Order exists; awaiting branch acceptance **or** early lifecycle before prep (see �29.10) |
| `CONFIRMED` | Branch **accepted**; ready to start preparation |
| `PREPARING` | Branch is preparing |
| `READY` | Ready for customer pickup |
| `COMPLETED` | Picked up / closed successfully |
| `CANCELLED` | Business cancellation (customer direct, approved request, branch decline, timeout, staff/admin) |

#### 29.4.2 `PaymentStatus` (financial � separate from fulfillment)

| Value | Meaning |
|-------|---------|
| `UNPAID` | No successful payment (future production create) |
| `PENDING` | Payment initiated with provider (future) |
| `PAID` | Payment captured successfully |
| `FAILED` | Last payment attempt failed (future) |
| `REFUNDED` | Refund completed via payment module (future) |

**TEMPORARY DEVELOPMENT BEHAVIOR:** Successful create ? **`PAID`** (�29.13).

**DEFERRED UNTIL PAYMENT PROVIDER:** Do not create fake `payments` rows, transaction IDs, or webhooks.

#### 29.4.3 `BranchAcceptanceStatus` (branch intake � separate from payment)

| Value | Meaning |
|-------|---------|
| `AWAITING_RESPONSE` | Paid (or dev-auto-paid); branch must accept/decline within deadline |
| `ACCEPTED` | Branch accepted within window |
| `DECLINED` | Branch declined within window |
| `TIMED_OUT` | No acceptance before `branch_response_deadline_at` (missed order) |

Terminal for intake: `ACCEPTED`, `DECLINED`, `TIMED_OUT`.

#### 29.4.4 `CancellationRequestStatus` (on `order_cancellation_requests` only)

| Value | Meaning |
|-------|---------|
| `PENDING` | Customer submitted; order **not** cancelled yet |
| `APPROVED` | Reviewer approved ? order becomes `CANCELLED` |
| `REJECTED` | Request denied; order continues |

---

### 29.5 Order number format

**APPROVED DESIGN:** `DC-YYMMDD-######`

Example: `DC-261013-000123` � prefix `DC`, branch-local calendar **YYMMDD**, 6-digit zero-padded sequence.

**Uniqueness:** Per **organization database** (no `organization_id` on order tables).

**Concurrency:** Table `order_number_daily_sequences` (`sequence_date` = branch-local date PK, `last_value`), row locked inside `createOrder` transaction; **UNIQUE** on `orders.order_number`.

---

### 29.6 Database tables (organization DB � APPROVED DESIGN � NOT IMPLEMENTED)

#### 29.6.1 `orders`

| Column | Type | Null | Notes |
|--------|------|------|-------|
| `id` | UUID | PK | |
| `order_number` | VARCHAR(32) | UK | �29.5 |
| `customer_user_id` | UUID | FK ? `users.id` | |
| `branch_id` | UUID | FK ? `branches.id` | Single-branch fulfillment |
| `status` | `OrderStatus` | | Fulfillment |
| `payment_status` | `PaymentStatus` | | Financial |
| `branch_acceptance_status` | `BranchAcceptanceStatus` | | Branch intake |
| `branch_response_deadline_at` | TIMESTAMPTZ | | `paid_at + 10 minutes` (or dev equivalent) |
| `branch_accepted_at` | TIMESTAMPTZ | Yes | Set on accept |
| `branch_declined_at` | TIMESTAMPTZ | Yes | Set on decline |
| `branch_response_missed_at` | TIMESTAMPTZ | Yes | Set on timeout (audit/reporting) |
| `currency_code` | CHAR(3) | | Default `SAR` |
| `subtotal_amount_minor` | INTEGER | | VAT-inclusive |
| `total_amount_minor` | INTEGER | | VAT-inclusive |
| `pickup_at` | TIMESTAMPTZ | | Scheduled pickup (**UTC**) |
| `branch_timezone` | VARCHAR(64) | | Snapshot |
| `branch_code`, `branch_name_en`, `branch_name_ar` | | | Snapshots |
| `customer_note` | TEXT | Yes | |
| `cancelled_at` | TIMESTAMPTZ | Yes | When `status ? CANCELLED` |
| `cancellation_reason` | TEXT | Yes | Direct cancel or approved request / decline / timeout note |
| `paid_at` | TIMESTAMPTZ | Yes | When `payment_status` becomes `PAID` |
| `refund_outcome` | VARCHAR(32) | Yes | **Future hook only:** e.g. `NOT_REQUIRED`, `PENDING`, `COMPLETED` � **no fake refunds in dev** |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**Indexes (indicative):** `(customer_user_id, created_at DESC)`, `(branch_id, branch_acceptance_status, branch_response_deadline_at)`, `(branch_id, status, pickup_at)`, `(payment_status)`.

#### 29.6.2 `order_items`

(Unchanged from prior design � snapshot lines, max 30 lines / 20 qty per line; merge duplicate `productId` at create recommended.)

#### 29.6.3 `order_status_events`

Immutable audit for **`OrderStatus`** changes (and optionally note when branch acceptance changes � prefer dedicated fields on `orders` for acceptance; use events for fulfillment transitions).

#### 29.6.4 `order_create_idempotency_keys`

Unchanged: unique `(customer_user_id, idempotency_key)`, request fingerprint, `order_id`.

#### 29.6.5 `order_cancellation_requests` (**recommended � �29.27**)

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | |
| `order_id` | UUID FK | |
| `customer_user_id` | UUID FK | Must match order owner |
| `status` | `CancellationRequestStatus` | |
| `requested_reason` | TEXT | Optional |
| `requested_at` | TIMESTAMPTZ | |
| `reviewed_by_user_id` | UUID | Nullable until review |
| `reviewed_at` | TIMESTAMPTZ | Nullable |
| `review_note` | TEXT | Optional |
| `created_at` | TIMESTAMPTZ | |

**Constraint (design):** At most **one** `PENDING` request per order (partial unique index or service check).

#### 29.6.6 Future payment tables (**DEFERRED UNTIL PAYMENT PROVIDER**)

`payments`, `payment_attempts`, `refunds` linked by `order_id` � real provider only; no V1 fake rows.

---

### 29.7 Order creation validation (service layer)

**Planned module home:** `src/modules/orders/` (see �29.19).

**Single transaction (summary):**

1. Customer auth: `CUSTOMER`; `customer_user_id = req.auth.userId`.
2. Branch: `ACTIVE`, `is_pickup_enabled = true`.
3. Pickup: �29.8.
4. Lines: 1�30 lines; qty 1�20; UUID products.
5. Catalog (**never trust client prices**): active product/category; `branch_products` row with `is_available = true` (same as customer menu).
6. **Stock (implementation phase):** �29.31 � until numeric stock ships, **`is_available` only** (�29.33).
7. Totals: �29.2.
8. Idempotency: �29.9.
9. Order number: �29.5.
10. Insert order, items, initial `order_status_events` (`? PENDING`).
11. **Payment settlement port** (�29.13): dev ? `PAID` + `paid_at` + start branch window.
12. Set `branch_acceptance_status = AWAITING_RESPONSE`, `branch_response_deadline_at = paid_at + 10 minutes`.

Reject invalid input with **4xx**; no partial orders.

---

### 29.8 Pickup scheduling rules (V1)

| Rule | Value |
|------|--------|
| Minimum lead time | **15 minutes** |
| Maximum horizon | **7 days** |
| Increment | **5 minutes** |
| Branch hours | Open day; local time ? open and **strictly < close** |
| Storage | `pickup_at` UTC; snapshot `branch_timezone` |
| Day of week | **0 = Sunday � 6 = Saturday** (implemented) |
| Capacity / slots | **Out of scope** |

Use a timezone library (e.g. `luxon`) in `orders/pickupSchedule.validate.ts`.

---

### 29.9 Idempotency (order create)

| Aspect | Design |
|--------|--------|
| Header | `Idempotency-Key` (required on create) |
| Scope | Unique `(customer_user_id, idempotency_key)` |
| Fingerprint | Hash of `branchId`, `pickupAt`, sorted lines, optional `customerNote` |
| Same key + same fingerprint | **200** + existing order body (replay) |
| Same key + different fingerprint | **409** `IDEMPOTENCY_KEY_REUSE_CONFLICT` |
| Transaction | Check inside create transaction **before** insert |

**TEMPORARY DEVELOPMENT BEHAVIOR:** Auto-`PAID` on first create must not duplicate orders on mobile retry � idempotency returns the same order with same `payment_status`.

---

### 29.10 Status transitions and permissions

#### 29.10.1 Fulfillment transitions (after branch **ACCEPTED**)

```
CONFIRMED ? PREPARING ? READY ? COMPLETED
```

Staff may move fulfillment forward only when `branch_acceptance_status = ACCEPTED` and `status` is not terminal.

Backward/skip transitions: **not allowed**.

#### 29.10.2 Branch acceptance (**APPROVED BUSINESS RULE**)

When `payment_status = PAID` and `branch_acceptance_status = AWAITING_RESPONSE`:

| Action | Actor | Result |
|--------|-------|--------|
| **Accept** | EMPLOYEE / MANAGER / ADMIN (branch scope) | `ACCEPTED`, `branch_accepted_at`, `status ? CONFIRMED` |
| **Decline** | Same | `DECLINED`, `branch_declined_at`, `status ? CANCELLED`, reason note |
| **Timeout** | System (�29.29) | `TIMED_OUT`, `branch_response_missed_at`, `status ? CANCELLED` |

**DEFERRED UNTIL PAYMENT PROVIDER:** Decline/timeout on real paid orders ? `refund_outcome = PENDING` for future payment module � **no** simulated refund in dev.

#### 29.10.3 Customer cancellation (**APPROVED BUSINESS RULE**)

| Window | Customer action | Order effect |
|--------|-----------------|--------------|
| **First 3 minutes** after `created_at` | `POST .../cancel` (direct) | `status ? CANCELLED` if still allowed (not already terminal / not past branch rules) |
| **After 3 minutes** | `POST .../cancellation-requests` | Creates `PENDING` request only � **order stays non-cancelled** |
| Request **approved** | MANAGER / ADMIN (branch scope) | `status ? CANCELLED` |
| Request **rejected** | Same | Order unchanged |

Direct cancel and approved cancellation are the **only** paths to customer-driven `CANCELLED` (plus branch decline/timeout).

#### 29.10.4 Role matrix (staff via `assertBranchAccess`)

| Action | CUSTOMER | EMPLOYEE | MANAGER | ADMIN |
|--------|----------|----------|---------|-------|
| Create order | Yes (own) | No | No | No |
| View own orders | Yes | No | No | No |
| Direct cancel (?3 min) | Yes (own) | No | No | No |
| Submit cancellation request (>3 min) | Yes (own) | No | No | No |
| View branch orders | No | Yes (assigned) | Yes (assigned) | Yes (org) |
| Accept / decline (intake) | No | **Yes (assigned)** | Yes | Yes |
| Fulfillment status updates | No | Yes (assigned) | Yes | Yes |
| Review cancellation request | No | **No** (default) | Yes (assigned) | Yes |

**APPROVED BUSINESS RULE (closes C4 for intake):** **EMPLOYEE** may **accept/decline** orders for **assigned branches** during the 10-minute window. Cancellation request **approval** defaults to **MANAGER + ADMIN** (not EMPLOYEE) unless client later expands.

Authorization: reuse `staff_branch_assignments` + `assertBranchAccess` � **no new permission engine**.

---

### 29.11 Customer API plan

**Phase A (CURRENT IMPLEMENTATION):** routes mounted at `/api/orders` — see **§29.32**.

**Phase B+ (NOT IMPLEMENTED):** cancel, cancellation-requests.

Tenant + Customer JWT. Customer may access **own** orders only (`customer_user_id` filter).

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/orders` | Create (`Idempotency-Key`) |
| `GET` | `/api/orders` | List own (paginated) |
| `GET` | `/api/orders/{orderId}` | Detail + items + status history + branch acceptance summary |
| `POST` | `/api/orders/{orderId}/cancel` | Direct cancel within **3-minute** window (�29.10.3) |
| `POST` | `/api/orders/{orderId}/cancellation-requests` | After 3 minutes � body `{ reason? }` |
| `GET` | `/api/orders/{orderId}/cancellation-requests` | Optional: list requests for own order (or embed latest in detail) |

Create body: `{ branchId, pickupAt, items: [{ productId, quantity }], customerNote? }` � **no prices**.

---

### 29.12 ERP / staff API plan

**Phase A (CURRENT IMPLEMENTATION):** read-only list/detail at `/api/admin/orders` — see **§29.32**.

**Phase B+ (NOT IMPLEMENTED):** branch-response, status PATCH, cancellation review.

Mount under `/api/admin/orders`. Staff JWT + `requireStaffMiddleware`; load roles + assignments from DB for writes.

| Method | Path | Roles | Purpose |
|--------|------|-------|---------|
| `GET` | `/api/admin/orders` | ADMIN (all branches), MANAGER/EMPLOYEE (assigned) | Filters: `branchId`, `status`, `branchAcceptanceStatus`, date range |
| `GET` | `/api/admin/orders/{orderId}` | Same | Detail; **403** if branch out of scope |
| `POST` | `/api/admin/orders/{orderId}/branch-response` | EMPLOYEE/MANAGER/ADMIN (branch) | Body `{ action: "ACCEPT" \| "DECLINE", note? }` |
| `PATCH` | `/api/admin/orders/{orderId}/status` | EMPLOYEE/MANAGER/ADMIN (branch) | Fulfillment `{ status, note? }` after accepted |
| `GET` | `/api/admin/cancellation-requests` | MANAGER/ADMIN | Optional queue: `PENDING`, scoped by branch |
| `POST` | `/api/admin/orders/{orderId}/cancellation-requests/{requestId}/review` | MANAGER/ADMIN | `{ decision: "APPROVE" \| "REJECT", note? }` |

**Swagger:** ERP surface only for admin order routes (�29.17).

---

### 29.13 Payment � production vs temporary development

**APPROVED BUSINESS RULE (closes C2 behavior):** Customers **always pay inside the mobile app** in production.

**DEFERRED UNTIL PAYMENT PROVIDER:** Real integration (HyperPay, Stripe, etc.), webhooks, payment attempts, fake transaction IDs � **do not implement**.

#### 29.13.1 Future production flow

```
Checkout ? stock/availability validation ? initiate real provider
? verified success ? PaymentStatus = PAID ? branch notification
? 10-minute accept/decline window ? fulfillment
```

Create order may remain **`UNPAID`** until webhook/confirm marks **`PAID`**, then branch intake starts (deadline from **`paid_at`**).

#### 29.13.2 TEMPORARY DEVELOPMENT BEHAVIOR

```
Valid createOrder (transaction success) ? PaymentStatus = PAID, paid_at = now()
? branch_acceptance AWAITING_RESPONSE + deadline
```

**Isolation (APPROVED DESIGN):** Introduce a small **`OrderPaymentSettlementPort`** (interface) in `src/modules/orders/payment/`:

| Implementation | When | Behavior |
|----------------|------|----------|
| `DevelopmentAutoPaidSettlement` | `NODE_ENV`/feature flag until provider exists | Sets `PAID` inside same transaction as order create |
| `GatewayPaymentSettlement` | After provider chosen | Creates real `payments` row, async confirm, webhooks |

Replace dev implementation **without** redesigning the Orders domain. **Do not** insert fake payment gateway records in dev.

---

### 29.14 Cancellation vs refund

| Concept | Layer | Orders V1 |
|---------|-------|-----------|
| **Order cancellation** | `OrderStatus ? CANCELLED`, audit events | Implemented in workflow |
| **Refund** | Payment module + provider | **DEFERRED** |

Rules:

- Cancelling **`UNPAID`** (future): no refund.
- Cancelling **`PAID`**: set optional `refund_outcome = PENDING` for future automation � **do not** set `PaymentStatus = REFUNDED` without provider confirmation.
- Branch **decline** or **timeout** on paid order: same refund hook � **no simulated money movement in dev**.

---

### 29.15 Security checklist (design)

| Threat | Mitigation |
|--------|------------|
| Price tampering | Recalculate from DB catalog only |
| IDOR (customer) | Filter `customer_user_id` |
| IDOR (staff) | `assertBranchAccess(order.branch_id)` |
| Cross-tenant | `organizationPrisma` from tenant middleware only |
| Idempotency abuse | Key scoped to authenticated customer |
| Invalid transitions | Central validators per concern |
| Order number race | Sequence row lock |
| Duplicate create on retry | Idempotency table |

---

### 29.16 Atomic create transaction (concurrency)

**Single `organizationPrisma.$transaction`:**

1. Idempotency resolve (early return).
2. Branch + hours validation.
3. Pickup validation.
4. Products + `branch_products` (future: lock stock rows � �29.32).
5. Order number sequence lock.
6. Insert order, items, status event, idempotency row.
7. **`OrderPaymentSettlementPort.applyOnCreate(order)`** � dev: `PAID` + branch deadline.

Post-commit (future): notifications, Socket.IO, payment webhooks � outside transaction.

**Future stock integration point:** After line validation, **reserve or decrement** numeric stock in the **same transaction** as payment confirmation (production) or dev auto-PAID � �29.32.

---

### 29.17 Swagger / OpenAPI integration plan (NOT YET)

1. Add paths to `src/swagger/source/openapi.master.json`.
2. Register in `src/swagger/surfacePathRegistry.ts` (Customer vs ERP paths from �29.11��29.12).
3. `npm run openapi:sync` ? regenerate surface specs.
4. Flutter / ERP codegen per existing pipelines.

Never expose `/api/admin/orders*` on Customer surface.

---

### 29.18 Future frontend integration (documentation only)

**Customer:** Backend ? Customer OpenAPI ? Flutter codegen ? Orders UI.

**ERP:** Backend ? ERP OpenAPI ? `dane_cafe_erp_frontend` generate-api ? Orders UI.

No frontend changes in design-only tasks.

---

### 29.19 Module layout (planned)

```
src/modules/orders/
  payment/
    orderPaymentSettlement.port.ts
    developmentAutoPaidSettlement.ts   # TEMPORARY DEVELOPMENT BEHAVIOR
    # gatewayPaymentSettlement.ts      # DEFERRED UNTIL PAYMENT PROVIDER
  branchAcceptance.ts
  branchAcceptanceTimeout.ts
  cancellation/
    directCancel.service.ts
    cancellationRequest.service.ts
  errors.ts
  money.ts
  pickupSchedule.ts
  orderNumber.ts
  idempotency.ts
  orderTransitions.ts
  customer/ ...
  admin/ ...
src/schema/orders/
src/controller/customer/orders/
src/controller/admin/orders/
```

---

### 29.20 Remaining open decisions

**Client / product � CLOSED**

| # | Topic | Resolution |
|---|--------|------------|
| C1 | VAT | **CLOSED** � inclusive prices only; no VAT math on Orders V1 |
| C2 | Pay in app | **CLOSED** � always in app in production; provider **DEFERRED**; dev auto-**PAID** |
| C3 | Refunds | **DEFERRED** until payment provider; no fake refunds |
| C4 | Employee intake | **CLOSED** � EMPLOYEE accept/decline on assigned branches |
| � | Customer cancel | **CLOSED** � 3 min direct; then approval request |

**Still open (genuine)**

| # | Question |
|---|----------|
| ~~S1~~ | **CLOSED (§30):** separate `branch_product_stock` 1:1 via `branch_product_id` |
| ~~S2~~ | **CLOSED (§30):** menu shows product with `isInStock=false` when qty=0; `is_available` unchanged |
| ~~S3~~ | **CLOSED (§30):** ADMIN any branch; MANAGER assigned; EMPLOYEE read-only |
| S4 | **Notifications:** push/email to branch on new order � channel/provider deferred |
| S5 | **Cancellation:** can customer submit **multiple** requests after rejection, or one-shot? (Recommend: allow new request after `REJECTED` with audit) |
| S6 | **Production create API:** single `POST /orders` that stays `UNPAID` vs separate checkout endpoint � finalize when provider API known |

**Developer defaults (can proceed)**

| # | Decision | Default |
|---|----------|---------|
| D1 | Idempotent replay HTTP code | `200` |
| D2 | Merge duplicate product lines | Yes |
| D3 | ERP list sort | `pickup_at ASC`, `created_at` |
| D4 | Timezone library | `luxon` |
| D5 | Cancellation requests | Separate table (�29.27) |

---

### 29.21 Architecture decision log (Orders V1)

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-10-12 | Initial Orders V1 design | Pickup, snapshots, idempotency |
| 2026-10-13 | VAT-inclusive totals only; no VAT fields on orders | Client confirmed simplicity |
| 2026-10-13 | `DevelopmentAutoPaidSettlement` behind port | Test workflow without fake gateway |
| 2026-10-13 | `BranchAcceptanceStatus` + 10-minute deadline | Separate from payment |
| 2026-10-13 | `order_cancellation_requests` table | Audit + approval without false cancel |
| 2026-10-13 | Missed order via `TIMED_OUT` + timestamps on order | Minimal reporting |
| 2026-10-13 | Numeric branch stock (Option B) before production pay | Overselling prevention |
| 2026-10-13 | Timeout: lazy enforcement + shared service | No new infra required V1 |

---

### 29.22 Change log (�29)

| Date | Version | Notes |
|------|---------|-------|
| 2026-10-13 | 1.26.0 | Finalized �29 per client decisions (VAT, payment, branch intake, cancellation, stock direction, phases) |
| 2026-10-12 | 1.25.0 | Initial �29 ORDERS V1 design |

---

### 29.23 Entity diagram (Orders V1 � DESIGN)

```mermaid
erDiagram
  users ||--o{ orders : places
  branches ||--o{ orders : fulfills
  orders ||--o{ order_items : contains
  orders ||--o{ order_status_events : audit
  orders ||--o{ order_cancellation_requests : may_have
  products ||--o{ order_items : referenced
  users ||--o{ order_create_idempotency_keys : idempotent
  orders ||--o| order_create_idempotency_keys : result

  orders {
    uuid id PK
    string order_number UK
    enum status
    enum payment_status
    enum branch_acceptance_status
    timestamptz branch_response_deadline_at
    int total_amount_minor
  }
  order_cancellation_requests {
    uuid id PK
    uuid order_id FK
    enum status
  }
```

---

### 29.24 Customer cancellation request data model (recommendation)

**Recommendation:** **Option B � separate `order_cancellation_requests` table** (�29.6.5).

| Criterion | Fields on `orders` only | Separate table |
|-----------|---------------------------|----------------|
| Order stays non-cancelled while pending | Awkward (nullable status flags) | Natural |
| Reviewer audit | Mixed with order row | Clear columns |
| History if multiple requests | Poor | Full history |
| Refund integration later | Weak link | Request id ? refund case |

**Why not only order fields:** A submitted request must **not** set `OrderStatus = CANCELLED`; keeping request lifecycle on the order row blurs fulfillment state and complicates ERP queues.

---

### 29.25 Branch 10-minute acceptance (summary)

**APPROVED BUSINESS RULE:** After payment success (or dev auto-PAID), branch has **10 minutes** to **ACCEPT** or **DECLINE**.

- Store **`branch_response_deadline_at`** (required).
- **`branch_acceptance_status`** drives ERP/actionability � not `PaymentStatus`.
- Missed window ? **`TIMED_OUT`**, order **`CANCELLED`**, branch flagged via **`branch_response_missed_at`** + queryable status (�29.30).
- **DEFERRED:** actual refund execution.

---

### 29.26 Timeout processing (V1 recommendation)

| Approach | Pros | Cons |
|----------|------|------|
| Lazy on read/write | No new infra; easy V1 | List views may show stale `AWAITING` until touched |
| Scheduled worker | Timely | Requires job runner not in backend yet |
| Queue delayed job | Precise | Redis/queue **planned**, not present |

**APPROVED DESIGN for V1:** **Lazy enforcement** in a shared function `ensureBranchAcceptanceDeadline(order)` invoked from:

- ERP get/list order paths
- Accept/decline attempts
- Optional customer get order

When `now > branch_response_deadline_at` and status is `AWAITING_RESPONSE`, atomically transition to **`TIMED_OUT`** + `CANCELLED` + missed timestamp.

**Future:** add cron/worker calling the same function for timely notifications � same business logic, no redesign.

---

### 29.27 Missed order / branch flag (minimal audit)

**APPROVED DESIGN � simplest professional approach:**

- **No** separate disciplinary/analytics subsystem in V1.
- Represent miss as: `branch_acceptance_status = TIMED_OUT`, `branch_response_missed_at` set, `order_status_events` note (`actor_role_key = SYSTEM`).
- Manager/Super Admin reporting: aggregate orders where `TIMED_OUT` grouped by `branch_id` and date range.

Optional later: materialized daily counters � not required for V1.

---

### 29.28 Stock options analysis (**IMPLEMENTED — see §30**)

Context: ~**50 branches**, cafe menu, concurrent mobile customers, stock check **before** real payment, admin/manager branch control.

| Option | Description | Dan Cafe fit |
|--------|-------------|--------------|
| **A** | `is_available` boolean only (current) | Simple; **cannot prevent overselling** when many buyers take last unit |
| **B** | Branch-level **numeric quantity** per product | **Recommended V1** � enough for oversell prevention, admin adjust, audit via adjustments table later |
| **C** | Full inventory (movements, ingredients, receiving) | Overkill for first mobile ordering wave; defer |

**ONE recommendation:** **Option B** � add numeric **`quantity_on_hand`** (or sibling table) per `(branch_id, product_id)`, admin/manager adjust APIs, order flow validates `quantity >= requested` and **atomically decrements** on confirmed payment (�29.32).

**Schema/API finalized in Stock V1 (§30).**

---

### 29.29 Stock + payment concurrency (future)

**Problem:** Two customers buying the last unit simultaneously � naive read-check-write can oversell.

**APPROVED DESIGN direction (simplest safe):**

1. **At payment confirmation** (production) or dev auto-PAID: in the **same DB transaction**, `SELECT ... FROM branch_product_stock FOR UPDATE` (or lock `branch_products` row), verify quantity, decrement.
2. **Optional V1.5:** **Reservation** � hold quantity for N minutes during checkout with expiry � only if payment latency/abandonment causes noticeable oversell; start with atomic decrement at pay if checkout is short.

Real payment **after** stock check implies: create may be `UNPAID` with soft check, then **hard lock + decrement** when marking `PAID`. Dev auto-PAID performs hard check+decrement in one transaction once Option B exists.

Until Option B: **`is_available`** is necessary but **not sufficient** for production payment go-live.

---

### 29.30 Implementation phases

#### Development / testing sequence (recommended)

| Phase | Scope | Notes |
|-------|--------|-------|
| **A** | Core domain + customer/ERP APIs + idempotency + pickup + **`DevelopmentAutoPaidSettlement`** + **`is_available` validation** | Enables end-to-end testing now |
| **B** | Branch accept/decline + deadline + lazy timeout + missed flag + direct cancel + cancellation requests | Depends on A |
| **C** | Numeric branch stock (Option B) + atomic decrement at settlement | Required before real payments |
| **D** | Real payment provider + webhooks + refunds | **DEFERRED UNTIL PAYMENT PROVIDER** |

Phases **A** and **B** can proceed **without** stock numeric fields using **`is_available` temporarily** (�29.21).

#### Production readiness (strict order)

1. Option **B** stock live with concurrency-safe decrement at **`PAID`**.
2. Real payment provider integrated via **`GatewayPaymentSettlement`**.
3. Refund module wired for cancel / decline / timeout on paid orders.
4. Branch notifications (if required for SLA).

**Do not go live with real payments using Option A alone.**

---

### 29.31 What Core Orders implements immediately (Phase A)

See **§29.32** — Phase A is **implemented**.

---

### 29.32 Phase A implementation (CURRENT IMPLEMENTATION — 2026-10-14)

| Area | Detail |
|------|--------|
| **Migration** | `prisma/organization/migrations/20261014000000_add_orders_v1_phase_a/` |
| **Prisma** | `Order`, `OrderItem`, `OrderStatusEvent`, `OrderCreateIdempotencyKey`, `OrderNumberDailySequence`; enums `OrderStatus`, `PaymentStatus`, `BranchAcceptanceStatus` |
| **Module** | `src/modules/orders/` — create/list/get (customer + admin), `pickupSchedule.ts`, `orderNumber.ts`, `idempotency.ts`, `money.ts`, `payment/orderPaymentSettlement.port.ts` (`DevelopmentAutoPaidSettlement`) |
| **Routes** | `src/routes/customer/orders.route.ts`, `src/routes/admin/orders.route.ts` |
| **Auth** | Customer: `orgAccessJwtMiddleware` + `requireCustomerMiddleware`. Staff: `requireRoleMiddleware(ADMIN, MANAGER, EMPLOYEE)` + `assertBranchAccess` on order branch |
| **Create transaction** | Single `$transaction`: customer session, idempotency, branch/product validation, pickup, sequence + insert order/items/event/idempotency, settlement port applies **PAID** + branch deadline fields |
| **Availability (temporary)** | `branch_products.is_available = true` only — **numeric stock NOT implemented** |
| **Idempotency** | Header `Idempotency-Key`; unique `(customer_user_id, idempotency_key)`; SHA-256 fingerprint; replay **200**, create **201**, conflict **409** |
| **OpenAPI** | Master **v1.14.0**; Customer: `/api/orders*`; ERP: `/api/admin/orders*` |
| **Tests** | `src/modules/orders/*.test.ts` |

**Phase B (§31):** branch accept/decline, lazy timeout, customer cancel / cancellation requests + staff review, stock restore once — **implemented**.  
**Fulfillment (F1):** see **§33** — forward-only `CONFIRMED → PREPARING → READY → COMPLETED` via `PATCH /api/admin/orders/:orderId/status`.  
**Still NOT implemented:** `GatewayPaymentSettlement`, real refunds, notifications, timeout background worker, loyalty earning on COMPLETED.

**Known limitation:** Production payment go-live requires numeric stock (§29.28) and real payment provider (§29.13) before replacing `DevelopmentAutoPaidSettlement`.

---

*End of §29 — ORDERS V1 (Phase A implemented).*

---

---

## 30. BRANCH PRODUCT STOCK V1 (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-14)  
> **Not implemented:** stock reservations, movement ledger, ingredients, restoration on cancel/decline (Orders Phase B), low-stock notifications.

### 30.1 Design choice: `branch_product_stock` (1:1 with `branch_products`)

**CURRENT IMPLEMENTATION:** Separate table **`branch_product_stock`** with required **`branch_product_id`** (unique FK → `branch_products.id`, ON DELETE CASCADE).

| Approach | Why chosen / rejected |
|----------|------------------------|
| Column on `branch_products` | Rejected — keeps availability (`is_available`) separate from numeric balance; stock row lifecycle tied to offering row |
| Independent `(branch_id, product_id)` only | Rejected — duplicates branch_products keys; weaker guarantee that stock exists only for offered products |
| **1:1 via `branch_product_id`** | **Chosen** — exactly one balance per offering; cascade delete when offering removed |

### 30.2 Semantics

| Concept | Meaning |
|---------|---------|
| `branch_products.is_available` | Manual branch disable (independent of quantity) |
| `branch_product_stock.quantity` | Sellable units (integer ≥ 0) |
| Customer orderable | Active product + offered + `is_available=true` + **quantity ≥ requested** |
| Initial migration | Existing `branch_products` → stock rows with **quantity = 0** (not orderable until staff sets stock) |
| New offering | `upsertAdminBranchProduct` ensures stock row at **0** via `ensureBranchProductStockRow` |

**Do not** auto-toggle `is_available` when quantity hits 0 or increases.

### 30.3 ERP APIs

| Method | Path | Write roles |
|--------|------|-------------|
| `GET` | `/api/admin/branches/{branchId}/stock` | ADMIN (any), MANAGER/EMPLOYEE (assigned) |
| `PUT` | `/api/admin/branches/{branchId}/stock/{productId}` | ADMIN (any), MANAGER (assigned); **EMPLOYEE forbidden** |

Body for PUT: `{ "quantity": <non-negative integer> }` — **absolute** level, not delta. Max **999999** (V1).

Module: `src/modules/stock/`.

### 30.4 Customer menu

**Additive field:** `isInStock` on each menu product (`true` when `is_available && quantity > 0`). Exact quantity is **not** exposed. Existing `isAvailable` remains the manual branch flag.

### 30.5 Order integration (`POST /api/orders`)

Inside the existing create transaction (after idempotency short-circuit, before order insert):

1. Validate offering + `is_available` (unchanged).
2. **`consumeBranchProductStock`** — sort lines by `productId`, `SELECT … FOR UPDATE` on stock rows, verify quantity, then conditional `UPDATE … WHERE quantity >= requested`.
3. Idempotent replay returns existing order **without** second decrement.

Error when quantity insufficient: **`ORDER_INSUFFICIENT_STOCK`** (distinct from `ORDER_PRODUCT_UNAVAILABLE`).

### 30.6 Concurrency

- Row locks: PostgreSQL **`FOR UPDATE`** on `branch_product_stock` rows (via join to `branch_products`).
- Deterministic lock order: **productId ascending** (deadlock reduction).
- Decrement uses **`UPDATE … AND quantity >= requested`** so concurrent writers cannot oversell.

### 30.7 Future restoration (Phase B)

**`restoreBranchProductStock(tx, branchId, lines)`** implemented as a stub for cancel/decline/timeout — **not wired** until Orders Phase B.

### 30.8 Real payment / reservations

With development **auto-PAID**, stock is consumed in the same transaction as order create. When a real payment gateway is added, revisit **reservation before pay** vs **decrement on confirmed pay** — **no reservation tables in V1**.

### 30.9 Tests

`src/modules/stock/*.test.ts`, extended `orders.service.test.ts` (deduct, insufficient, idempotent replay), menu test for `isInStock`.

---

---

## 31. ORDERS PHASE B (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-14)  
> **Module home:** `src/modules/orders/lifecycle/`

### 31.1 Schema

| Addition | Purpose |
|----------|---------|
| `orders.stock_restored_at` | Exactly-once stock restoration marker |
| `order_cancellation_requests` | One row per order (unique `order_id`); status `PENDING` / `APPROVED` / `REJECTED` |
| Migration | `20261014020000_add_orders_phase_b` |

### 31.2 Branch accept / decline

| Action | API | Roles | Stock |
|--------|-----|-------|-------|
| Accept | `POST /api/admin/orders/:orderId/accept` | ADMIN (any), MANAGER/EMPLOYEE (assigned) | No change (already consumed at create) |
| Decline | `POST /api/admin/orders/:orderId/decline` | Same | **Restore once** |

Accept: `branchAcceptanceStatus=ACCEPTED`, `orderStatus=CONFIRMED`.  
Decline: `DECLINED`, `orderStatus=CANCELLED`, optional `reason` body.

### 31.3 Lazy 10-minute timeout

**`ensureBranchAcceptanceDeadline`** runs inside transactions before reads/mutations (detail, accept, decline, cancel, cancellation request/review). When `AWAITING_RESPONSE` and `now >= branch_response_deadline_at`, atomically sets `TIMED_OUT`, `CANCELLED`, `branch_response_missed_at`, restores stock **once**, writes `order_status_events` (`actor_role_key=SYSTEM`).

**No cron/worker in V1** — background enforcement may be added later.

### 31.4 Customer cancellation

| Window | API | Effect |
|--------|-----|--------|
| ≤ **3 minutes** from `created_at` (server time) | `POST /api/orders/:orderId/cancel` | `CANCELLED` + restore stock once |
| After 3 minutes | `POST /api/orders/:orderId/cancellation-request` | `PENDING` request only; order stays active |
| Staff approve | `POST /api/admin/orders/:orderId/cancellation-request/approve` | ADMIN/MANAGER assigned → `CANCELLED` + restore once |
| Staff reject | `POST .../reject` | Request `REJECTED`; order unchanged; **no** second request allowed (V1) |

### 31.5 Stock restoration

**`restoreOrderStockOnce`** claims `stock_restored_at` via conditional `updateMany`, then **`restoreBranchProductStock`** (row locks, productId sort). Same transaction as lifecycle transition.

### 31.6 Concurrency

Order row: **`SELECT … FOR UPDATE`** before transitions. State changes use conditional **`updateMany`** on expected status/acceptance. Prevents double accept/decline/cancel and double stock restore.

### 31.7 DTOs (additive)

Customer detail: `canCancelDirectly`, `canRequestCancellation`, `cancellationRequest`.  
ERP detail: `canAccept`, `canDecline`, `canApproveCancellation`, `canRejectCancellation`, plus admin cancellation fields.

### 31.8 Dev auto-PAID / refunds

Cancel/decline/timeout/approved cancellation **do not** fake refunds or set `REFUNDED`. Real refund execution deferred until payment gateway integration.

### 31.9 Tests

`src/modules/orders/lifecycle/*.test.ts` — lifecycle rules, restore once, accept/decline/timeout/cancel/request/review; Phase A + Stock V1 regression suites remain green.

---

## 32. LOYALTY + MEMBERSHIP QR + BUSINESS CONFIGURATION (ARCHITECTURE)

> **Status:** **PARTIAL** — L2–**L6 redemption** implemented (§34–§37). General refund earning reversal, 6+1 cups, manual adjustments, walk-in loyalty **not implemented**.  
> **Depends on:** Order fulfillment **`COMPLETED`** — **implemented** in **§33 (F1)**.

### 32.1 Current-system facts (loyalty-relevant)

| Area | Finding |
|------|---------|
| **Customers** | `OrganizationUser` + `UserRole` → `CUSTOMER`; created in `verifyCustomerOtp` on first OTP registration (no separate customer table). |
| **Orders money** | Integer **minor units** (halalas); `total_amount_minor` / `subtotal_amount_minor` on `Order` (`money.ts`). |
| **Order status** | Enum includes `CONFIRMED` → `PREPARING` → `READY` → `COMPLETED`; Phase B implements accept → **`CONFIRMED` only** — no fulfillment PATCH yet (§29.32). |
| **Loyalty trigger** | Points earn **only** when `Order.status = COMPLETED` (business rule). |
| **RBAC** | `ADMIN`, `MANAGER`, `EMPLOYEE`, `CUSTOMER`; staff routes use `requireRoleMiddleware` + branch scope. |
| **Config today** | No org-DB business settings table; platform `organization_features.config_json` is **not** ERP admin settings. |
| **Future doc names** | §12.2 listed `loyalty_accounts` / `loyalty_transactions` — **superseded** by design below (wallet + ledger naming). |

### 32.2 Recommended implementation sequence

| Phase | Scope |
|-------|--------|
| **F1 — Order fulfillment** | **Done (§33).** |
| **L2 — Business configuration** | **Done (§34).** |
| **L3 — Membership identity** | **Done (§35).** Auto-issue on registration + backfill; customer GET membership; staff lookup by token. |
| **L4 — Loyalty earn** | **Done (§36).** Wallet + ledger; earn in same DB transaction as `READY` → `COMPLETED`; exactly-once per order. |
| **L5 — ERP + Flutter UX** | Config screen, QR scanner page, Flutter Membership screen. |
| **L6 — Redemption** | **Done (§37).** Optional points discount on app order create; cancellation **REVERSAL** restores redeemed points. |
| **Later** | 6+1 cups (separate module), general refund → earning **REVERSAL**, manual `ADJUSTMENT`. |

### 32.3 Membership QR (summary)

- **1:1** `customer_memberships` row per customer user; created in **same transaction** as first customer registration (and backfill migration for existing customers).
- **QR payload:** opaque public token only, e.g. prefix `DC1.` + 128-bit random base64url — **not** UUID, phone, email, or JWT.
- **DB:** store `token_hash` (SHA-256, unique) for staff lookup; store `token` (or app-encrypted ciphertext) for stable customer display — high entropy, rate-limited lookup API.
- **Rotation/revocation:** optional `revoked_at` / reissue admin action — **future**; V1 permanent token unless security incident.

### 32.4 Business configuration (summary)

**Implemented in §34 (L2).** Registry + `business_settings` + `business_configuration_audits` + ERP Settings UI. Earning uses these keys at completion time (§36).

### 32.5 Loyalty (summary)

- **Earn formula:** `points = floor(eligible_amount_minor / spend_amount_minor) * points_per_spend_block` (integer math; **floor** recommended).
- **Eligible amount (L6):** `order.total_amount_minor` = **final money paid after loyalty discount** (earn uses post-redemption payable amount).
- **Snapshot:** store spend block + points per block + eligible minor on each **EARN** ledger row.
- **Wallet:** stored `points_balance` on `customer_loyalty_wallets` + immutable `loyalty_transactions`; update in one transaction with earn.
- **Exactly-once earn:** `UNIQUE (source_order_id, type)` on ledger (EARN + REDEEM + REVERSAL per order); `orders.loyalty_processed_at` claim marker for earn.

### 32.6 Swagger surfaces (planned)

| Surface | Paths (conceptual) |
|---------|-------------------|
| **Customer** (`customer.openapi.json`) | `GET /api/membership`, `GET /api/loyalty`, `GET /api/loyalty/transactions` |
| **ERP** (`erp.openapi.json`) | `GET/PUT /api/admin/settings/business`, `GET .../audits` (**L2**); `POST /api/admin/membership/lookup` (**L3**) |

Full design report: product/architecture review **2026-10-19** (chat deliverable).

---

---

## 33. ORDER FULFILLMENT F1 (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-19)  
> **Module:** `src/modules/orders/lifecycle/updateFulfillmentStatus.service.ts`

### 33.1 Transitions (forward-only)

| From | To | Allowed |
|------|-----|---------|
| `CONFIRMED` | `PREPARING` | Yes |
| `PREPARING` | `READY` | Yes |
| `READY` | `COMPLETED` | Yes |
| Any skip / backward | | **No** |

Requires `branch_acceptance_status = ACCEPTED`, order not `CANCELLED` / not already `COMPLETED`.

### 33.2 API

| Method | Path | Roles |
|--------|------|-------|
| `PATCH` | `/api/admin/orders/:orderId/status` | ADMIN (any branch), MANAGER/EMPLOYEE (assigned branch) |

Body: `{ "status": "PREPARING" | "READY" | "COMPLETED" }`.

Errors: `ORDER_INVALID_FULFILLMENT_TRANSITION`, `ORDER_ALREADY_COMPLETED`, `ORDER_ALREADY_FINALIZED`, `ORDER_FORBIDDEN`.

### 33.3 Concurrency

`SELECT … FOR UPDATE` on order row; conditional `updateMany` on expected `status` + `ACCEPTED` intake.

### 33.4 DTO flags (ERP)

`canStartPreparing`, `canMarkReady`, `canComplete` on `AdminOrderPublic` (backend-derived).

### 33.5 Stock / loyalty

No stock changes on fulfillment transitions. **L4 loyalty earn** runs in the same transaction when status becomes `COMPLETED` (§36).

### 33.6 OpenAPI

Master **v1.17.0**; ERP-only path in `surfacePathRegistry.ts`.

---

---

## 34. BUSINESS CONFIGURATION L2 (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-20)  
> **Module:** `src/modules/businessConfig/`  
> **Migration:** `20261020000000_add_business_configuration_l2`

### 34.1 Models (organization DB)

| Model | Table | Purpose |
|-------|-------|---------|
| `BusinessSetting` | `business_settings` | Current value per registry key (`key` PK, `value_json`, `updated_by_user_id`) |
| `BusinessConfigurationAudit` | `business_configuration_audits` | Append-only change history |

### 34.2 Registry keys (initial)

| Key | Type | Default |
|-----|------|---------|
| `loyalty.enabled` | boolean | `false` |
| `loyalty.spend_amount_minor` | integer (halalas) | `1000` (10.00 SAR) |
| `loyalty.points_per_spend_block` | integer | `1` |

**Fallback:** if no DB row, `getBusinessSetting()` returns registry default (no seed required at startup).

### 34.3 APIs (ADMIN only)

| Method | Path |
|--------|------|
| `GET` | `/api/admin/settings/business` |
| `PUT` | `/api/admin/settings/business` |
| `GET` | `/api/admin/settings/business/audits` |

Batch `PUT` is atomic (single transaction: upsert + audit per changed key). OpenAPI **v1.18.0**, ERP surface only.

### 34.4 Registry keys (L6 redemption — same table)

| Key | Type | Default |
|-----|------|---------|
| `loyalty.redemption_enabled` | boolean | `false` |
| `loyalty.redemption_points` | integer | `10` |
| `loyalty.redemption_value_minor` | integer (halalas) | `100` (1.00 SAR) |

Independent from earning keys; not derived from earn rate.

### 34.5 Not implemented

6+1 cups, manual staff point adjustments, general refund earning reversal.

### 34.6 Nearby-branch geofence configuration (2026-11-25)

| Model | Table | Purpose |
|-------|-------|---------|
| `OrganizationGeofenceConfig` | `organization_geofence_config` | Singleton row per tenant (`singleton_key = default`): `geofence_enabled`, `geofence_radius_meters` (100–1000, default **150**) |

**Migration:** `20261125143000_organization_geofence_config`

**Module:** `src/modules/geofence/`

| Method | Path | Auth |
|--------|------|------|
| `GET` | `/api/admin/settings/geofence` | Organization ADMIN (JWT) |
| `PUT` | `/api/admin/settings/geofence` | Organization ADMIN (JWT) |
| `GET` | `/api/mobile-config` | None (tenant resolution only) |

`GET /api/mobile-config` returns `geofenceEnabled`, `geofenceRadiusMeters`, and all **ACTIVE** branches with valid coordinates (`id`, `nameEn`, `nameAr`, `latitude`, `longitude`). Customer location is not accepted or stored. Flutter geofence registration is a follow-up; config is ready for the app to consume.

**ERP:** Settings page → **Nearby Branch Notifications** card (enable toggle + global radius in meters).

---

## 35. MEMBERSHIP IDENTITY L3 (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-20)  
> **Module:** `src/modules/membership/`  
> **Migration:** `20261020100000_add_customer_memberships_l3`

### 35.1 Model (`customer_memberships`)

| Field | Purpose |
|-------|---------|
| `customer_user_id` | UNIQUE FK → `users.id` (one membership per customer) |
| `membership_token` | Stable opaque `DC1.*` string returned to owning customer only (V1 stored retrievable in org DB) |
| `token_hash` | UNIQUE SHA-256 hex for staff lookup index |
| `issued_at` | Member-since timestamp |

**Security (V1):** Plaintext retrievable token in tenant DB for stable QR display. Never log token values. Staff lookup responses omit raw token/hash. Future: encryption at rest or rotation/reissue admin flow.

### 35.2 Token format

`DC1.` + 22-char base64url encoding of **16 random bytes** (128-bit). Generated with Node `crypto.randomBytes` only.

### 35.3 Lifecycle

| Event | Behavior |
|-------|----------|
| New customer OTP registration | Same transaction: user + CUSTOMER role + membership row |
| Existing customer login | Reuses membership; **does not** create per login |
| Missing membership (legacy) | `npm run membership:backfill` (idempotent) or lazy create on `GET /api/membership` via `ensureCustomerMembership` |

### 35.4 APIs

| Method | Path | Auth |
|--------|------|------|
| `GET` | `/api/membership` | CUSTOMER Bearer |
| `POST` | `/api/admin/membership/lookup` | ADMIN / MANAGER / EMPLOYEE Bearer |

Lookup body: `{ "membershipToken": "DC1...." }`. Errors: `MEMBERSHIP_NOT_FOUND`, `MEMBERSHIP_INVALID`. Staff response includes masked phone (`*** *** 1234`), display name, member since, ACTIVE/INACTIVE, **read-only `pointsBalance`** — **no** token or hash.

### 35.5 Rate limiting

No new global rate-limit subsystem. Endpoints require authentication + role checks (existing OTP rate limits unchanged).

### 35.6 OpenAPI

Master **v1.19.0** — Customer surface: `GET /api/membership`; ERP surface: `POST /api/admin/membership/lookup` only.

### 35.7 Not implemented (post-L4)

Redemption, paying with points, refund/reversal ledger workflow, manual staff adjustments, 6+1 cups, walk-in purchase points from QR scan.

---

## 36. LOYALTY WALLET + EARN L4 (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-20)  
> **Module:** `src/modules/loyalty/`  
> **Migration:** `20261020120000_add_loyalty_wallet_l4`

### 36.1 Trigger and formula

- Points awarded **only** when staff transition **`READY` → `COMPLETED`** (`processOrderLoyaltyEarn` inside `updateAdminOrderFulfillmentStatus` transaction).
- **Not** on create, `PAID`, accept, `CONFIRMED`, `PREPARING`, or `READY` alone.
- Config from L2: `loyalty.enabled`, `loyalty.spend_amount_minor`, `loyalty.points_per_spend_block` (no hardcoded rates).
- `eligibleAmountMinor = order.totalAmountMinor`; `points = floor(eligible / spend) * pointsPerBlock` (integer math).
- If disabled or below threshold: **0 points**, **no EARN row**, order still completes; **`loyalty_processed_at` still set** so later config changes cannot backfill old orders.

### 36.2 Models (organization DB)

| Model | Table | Notes |
|-------|-------|--------|
| `CustomerLoyaltyWallet` | `customer_loyalty_wallets` | PK `customer_user_id`; `points_balance` ≥ 0 (CHECK); lazy create on first earn |
| `LoyaltyTransaction` | `loyalty_transactions` | Types enum includes `EARN` (implemented), `REDEEM`/`REVERSAL`/`ADJUSTMENT` (reserved); **UNIQUE** `source_order_id` for exactly-once earn |
| `Order.loyaltyProcessedAt` | `orders.loyalty_processed_at` | Claim marker after loyalty handling |

Each EARN stores `eligible_amount_minor` + `earn_config_snapshot_json` `{ enabled, spendAmountMinor, pointsPerSpendBlock }`.

### 36.3 Concurrency / exactly-once

1. Conditional `order.updateMany` where `loyalty_processed_at IS NULL` and `status = COMPLETED` claims processing.  
2. Wallet: `SELECT … FOR UPDATE` on wallet row; atomic balance update.  
3. Unique `source_order_id` on EARN prevents duplicate ledger rows on retries.

### 36.4 Customer APIs

| Method | Path | Response |
|--------|------|----------|
| `GET` | `/api/loyalty` | `{ pointsBalance, enabled }` |
| `GET` | `/api/loyalty/transactions` | Paginated EARN history (newest first); `orderNumber` when linked |

### 36.5 ERP

- `POST /api/admin/membership/lookup` includes `pointsBalance` (read-only).
- `AdminOrderPublic.loyaltyPointsEarned` on completed orders (from EARN ledger) after completion / GET detail.

### 36.6 OpenAPI

Master **v1.20.0** — Customer: `/api/loyalty`, `/api/loyalty/transactions`; ERP: updated lookup + order DTO.

### 36.7 Not implemented (post-L6)

General refund earning reversal, manual staff point adjustments, 6+1 cups, walk-in purchase earning.

### 36.8 Migration command

From `dan_cafe_backend`: `npm run prisma:deploy:organization` (after `npm run prisma:generate`).

---

## 37. LOYALTY POINT REDEMPTION L6 (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-20)  
> **Module:** `src/modules/loyalty/` (redemption calc/config/services) + `createOrder.service.ts` + cancel/decline/timeout/approve lifecycle  
> **Migration:** `20261020140000_add_loyalty_redemption_l6`  
> **OpenAPI:** **v1.22.0**

### 37.1 Business rules

- Optional `loyaltyPointsToRedeem` on customer order create (whole **blocks** only; backend validates).
- Redemption config is **separate** from earning (`loyalty.redemption_*` vs `loyalty.spend_amount_minor` / `loyalty.points_per_spend_block`).
- **Discount:** `blocks = points / redemption_points`; `discount_minor = blocks * redemption_value_minor`.
- **Payable total:** `total_amount_minor = subtotal_amount_minor - loyalty_discount_minor` (never negative; max redeem capped by wallet + order).
- **Earn (L4):** still on `COMPLETED`, using **`total_amount_minor` after discount** (money actually paid).

### 37.2 Order snapshot fields

| Field | Purpose |
|-------|---------|
| `loyalty_points_redeemed` | Points debited at create |
| `loyalty_discount_minor` | Discount applied |
| `loyalty_redemption_config_snapshot_json` | `{ pointsPerBlock, valueMinorPerBlock }` at checkout |
| `loyalty_redemption_restored_at` | Claim marker for cancellation restore |

### 37.3 Ledger

| Type | When | `points_delta` |
|------|------|----------------|
| `REDEEM` | Successful order create with points | Negative |
| `REVERSAL` | Order **CANCELLED** via direct cancel, decline, branch timeout, or approved cancellation request | Positive (restore redeemed points once) |

Wallet row locked (`FOR UPDATE`); `UNIQUE (source_order_id, type)` prevents double REDEEM/REVERSAL.

### 37.4 Deduction timing

Points deducted in the **same DB transaction** as order create (after stock consume and **order row insert**, so `source_order_id` FK is satisfied). Idempotent replay returns existing order — no second REDEEM.

### 37.5 Customer API

`GET /api/loyalty` adds: `earningEnabled`, `spendAmountMinor`, `pointsPerSpendBlock` (checkout earn preview), plus `redemptionEnabled`, `redemptionPointsPerBlock`, `redemptionValueMinorPerBlock`. Field `enabled` mirrors `earningEnabled`.

`CreateOrderBody.loyaltyPointsToRedeem` (optional). Errors: `LOYALTY_REDEMPTION_DISABLED`, `LOYALTY_INSUFFICIENT_POINTS`, `LOYALTY_INVALID_REDEMPTION_AMOUNT`, `LOYALTY_REDEMPTION_EXCEEDS_ORDER_TOTAL`.

`OrderPublic`: `loyaltyPointsRedeemed`, `loyaltyDiscount`, `subtotal` (pre-discount merchandise), `total` (final payable).

### 37.6 Not implemented

Membership tiers, manual staff point adjustment, walk-in loyalty, receipt upload, **general** payment-refund earning reversal (only redemption restore on cancel paths above). **Cup rewards:** see §38 (separate program).

### 37.7 Migration command

From `dan_cafe_backend`:

```bash
npm run prisma:generate && npm run prisma:deploy:organization
```

---

## 38. CUP REWARD PROGRAM C1 (CURRENT IMPLEMENTATION)

> **Status:** **IMPLEMENTED** (2026-10-24)  
> **Module:** `src/modules/cupRewards/` + order create/fulfillment/cancel integration  
> **Migrations:** `20261024160000_add_cup_rewards_c1`, `20261103160000_cup_rewards_branch_participation`, `20261103180000_cup_reward_sar_value`  
> **OpenAPI:** customer `GET /api/cup-rewards`, `CreateOrderBody.useCupReward`, order cup monetary fields; branch `cupRewardsEnabled`, membership lookup cup summary

### 38.1 Separate from loyalty points

Cup purchase progress and earned **fixed-value SAR rewards** use **`customer_cup_reward_accounts`**, **`cup_reward_grants`**, and **`cup_reward_transactions`** — not `loyalty_transactions` or a second points balance. Progress is organization-wide across participating branches.

### 38.2 Business rules

- **One completed customer order at a participating branch = one stamp** (product mix and line quantities do not add extra stamps).
- **Participation:** global `cups.enabled` **and** branch `cup_rewards_enabled` must both be true for stamp earn and for redeeming a reward at checkout.
- **Dynamic Nth purchase:** `cups.free_cup_number` (default **7** → complete **6** qualifying purchases → earn a reward). Required purchases = `freeCupNumber - 1`.
- **Configurable reward value:** `cups.reward_value_minor` (default **1500** = 15.00 SAR). Each earned reward is stored as a **`cup_reward_grants`** row with **`reward_value_minor` snapshot** at earn time (admin changes do not alter existing grants).
- Stamp awarded only when order transitions to **`COMPLETED`**. Orders that used a cup reward do **not** earn a stamp.
- **Redemption:** optional `useCupReward` on order create at a participating branch. **FIFO** — oldest `AVAILABLE` grant is consumed. Discount = `min(grant.rewardValueMinor, merchandise subtotal before loyalty)`. **No carry-forward** of unused value in V1 (full grant consumed). Pricing order: subtotal → **cup discount** → loyalty discount → payable total. Loyalty **earn** uses final payable. Zero-payable orders remain **PAID** under current dev settlement (no fake gateway).
- **Cancellation:** `restoreCupRewardOnce` restores the **same grant** with its original value exactly once.

### 38.3 Exactly-once

- `orders.cup_processed_at` claim + `UNIQUE (source_order_id, type)` on `cup_reward_transactions` for `STAMP_EARNED`, `FREE_CUP_EARNED`, `FREE_CUP_REDEEMED`, `REWARD_RESTORED`.
- `orders.cup_reward_grant_id` links redemption to the grant; grant status `REDEEMED` ↔ order id.
- Legacy `available_free_cups` counter kept in sync with grant count for compatibility; authoritative value per reward is on **`cup_reward_grants`**.

### 38.4 Configuration keys

| Key | Default |
|-----|---------|
| `cups.enabled` | `false` |
| `cups.free_cup_number` | `7` (min 2) |
| `cups.reward_value_minor` | `1500` (15.00 SAR) |

### 38.5 Migration command

From `dan_cafe_backend`:

```bash
npm run prisma:generate && npm run prisma:deploy:organization
```

Applies **`20261103180000_cup_reward_sar_value`**: creates `cup_reward_grants`, backfills one grant per legacy `available_free_cups` at **1500** minor, drops free-product order columns, adds `orders.cup_reward_value_minor` / `cup_reward_grant_id`.

---

## 39. Customer push notifications — Phase 2 (FCM engine)

> **Status:** **IMPLEMENTED** (2026-11-08, development only)  
> **OpenAPI:** `v1.25.0` — `GET/PATCH /api/me/notification-preferences`; device tokens remain `POST/DELETE /api/me/device-tokens`  
> **Migration (not auto-applied):** `20261108120000_notification_outbox_preferences` — apply with `npm run prisma:deploy:organization` when approved  
> **Phase 3 (not implemented):** order lifecycle hooks that enqueue notifications; no public “send to user” API

### 39.1 Architecture

| Piece | Location | Role |
|-------|----------|------|
| Firebase Admin | `src/config/firebase.ts` | Credentials from env only; never logged |
| FCM adapter | `src/modules/notifications/firebaseFcmMessaging.adapter.ts` | `sendEach` batch; invalid token codes → revoke row; logs token **fingerprints** only |
| FCM payload | `fcmSendPayload.ts` | Same Android config for every event: `priority: high`, `android.notification.channelId=dan_cafe_order_updates_v2`, `sound=default`, `visibility=public` |
| Port | `src/modules/notifications/fcmMessaging.port.ts` | Injectable for tests |
| Enqueue | `enqueueCustomerNotification.service.ts` | Idempotent `idempotencyKey` → `notification_outbox` |
| Delivery | `processNotificationOutboxItem.service.ts` | Preference gate → active devices → FCM data payload (all string values: `type`, `event`, `entityType`, optional `orderId`) |
| Worker | `notificationOutboxWorker.ts` | Poll per org DB; `FOR UPDATE SKIP LOCKED`; stale lock recovery; env `NOTIFICATION_OUTBOX_WORKER_ENABLED` (default on except `NODE_ENV=test`) |
| Customer prefs API | `/api/me/notification-preferences` | **CUSTOMER** + tenant Bearer |
| Phase 3 export | `src/utils/notifications.ts` | `enqueueCustomerNotification` for internal callers |

**Categories (DB + code):** `order_management`, `system_alerts`, `loyalty_rewards` (default **on**); `promotions`, `general_updates` (default **off** until opted in). Promotions opt-in sets `promotions_opted_in_at`.

**Outbox statuses:** `PENDING` → `PROCESSING` → `SENT` | `PARTIAL` | `FAILED` | `SKIPPED_PREFERENCE` | `SKIPPED_NO_DEVICES`. Retries use exponential backoff (`notificationBackoff.ts`). **`SKIPPED_NO_DEVICES` is not immediate:** when no active device token exists (e.g. FCM register still in flight after login), the row stays `PENDING` with backoff for up to 16 attempts, then terminal `SKIPPED_NO_DEVICES`. **Not** exactly-once FCM delivery.

**Security:** Raw FCM tokens and Firebase private keys never appear in API responses or logs. Invalid tokens revoked via `customer_device_tokens.revoked_at`.

**Device tokens (re-login):** `POST /api/me/device-tokens` on an existing `(customer_user_id, installation_id)` row clears `revoked_at` (same FCM token or rotation). The client must call register after every login — not only the first — because logout sets `revoked_at` and the worker only delivers to `revoked_at IS NULL` devices.

**RBAC:** Notification preference routes require **CUSTOMER** role (same as device tokens). Staff/ERP have no Phase 2 notification APIs.

### 39.2 Environment

| Variable | Purpose |
|----------|---------|
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Firebase Admin (existing) |
| `NOTIFICATION_OUTBOX_WORKER_ENABLED` | `true`/`1` to run worker (default on when not testing) |
| `NOTIFICATION_OUTBOX_POLL_INTERVAL_MS` | Default `5000` |
| `NOTIFICATION_OUTBOX_BATCH_SIZE` | Default `10` (max 50) |
| `NOTIFICATION_OUTBOX_LOCK_STALE_MS` | Default `120000` |

### 39.3 Tests

`src/modules/notifications/notificationEngine.test.ts` — mock `FcmMessagingPort`; covers enqueue dedup, multi-device EN/AR, preference blocks, invalid token cleanup, partial failure, backoff, worker claim/recovery, tenant isolation.

---

## 40. Order status push notifications — Phase 3

> **Status:** **IMPLEMENTED** (2026-11-08, development only)  
> **Scope:** Internal hooks only — no new public HTTP APIs  
> **Delivery:** Same Phase 2 outbox + worker (async FCM; never inside DB transactions)

### 40.1 Event mapping

| FCM `event` | When enqueued | Idempotency key |
|-------------|---------------|-----------------|
| `order.placed` | New order committed (`created: true`) | `order:{orderId}:order.placed` |
| `order.branch_accepted` | Branch accept changes intake to ACCEPTED | `…:order.branch_accepted` |
| `order.branch_declined` | Branch decline (not `order.cancelled`) | `…:order.branch_declined` |
| `order.branch_timeout` | Lazy deadline finalization in `ensureBranchAcceptanceDeadline` | `…:order.branch_timeout` |
| `order.preparing` | Fulfillment → `PREPARING` | `…:order.preparing` |
| `order.ready` | Fulfillment → `READY` | `…:order.ready` |
| `order.completed` | Pickup confirm → `COMPLETED` | `…:order.completed` |
| `order.cancelled` | Customer direct cancel or approved cancellation request | `…:order.cancelled` |

**Not notified:** cancellation request create/reject (pending review), idempotent retries (`changed: false`), failed transitions.

All payloads: `type: order_management`, `entityType: order`, `orderId` string, bilingual copy with `orderNumber`.

**Recipient:** `customerUserId` from the locked order row only (never from the client).

**Transaction:** Enqueue runs in the **same organization Prisma transaction** as the successful order mutation (outbox insert only). FCM send remains in the worker.

**Failures:** `enqueueOrderCustomerNotification` propagates enqueue errors so the surrounding order transaction rolls back (no silent missing outbox). Order lifecycle hooks call it inside the same Prisma transaction as the order mutation.

**Cancellation push:** `order.cancelled` is enqueued only on **direct cancel** (`POST …/cancel`) or **staff-approved** cancellation request — not when the customer merely **submits** a cancellation request (order stays active until ERP approves).

### 40.2 Code entry points

- `src/modules/notifications/enqueueOrderCustomerNotification.service.ts`
- `src/modules/notifications/orderNotificationEvents.ts`
- Hooks in `createOrder.service.ts`, `branchAcceptOrder.service.ts`, `branchDeclineOrder.service.ts`, `updateFulfillmentStatus.service.ts`, `customerDirectCancelOrder.service.ts`, `approveCancellationRequest.service.ts`, `ensureBranchAcceptanceDeadline.ts`, `completeReadyOrder.service.ts`

### 40.3 Tests

`src/modules/orders/lifecycle/orderCustomerNotifications.test.ts` — templates, idempotency, lifecycle enqueue behavior.

---

## 41. Socket.IO — Phase 1 foundation (IMPLEMENTED)

> **Status:** **IMPLEMENTED** (2026-11-08, development only)  
> **Scope:** Secure connection layer only — **no** order lifecycle broadcasts yet  
> **OpenAPI:** WebSocket events are **not** REST endpoints; documented here only

### 41.1 Architecture

| File | Role |
|------|------|
| `src/sockets/index.ts` | Attach Socket.IO to the existing Node HTTP server (idempotent); connection middleware; graceful `closeSocketIo()` |
| `socketHandshake.ts` | Read Bearer token + org slug hints from handshake (never log tokens) |
| `socketOrganization.ts` | Reuse `resolveTenant` + JWT tenant binding (`AUTH_ACCESS_TENANT_MISMATCH`) |
| `socketAuth.ts` | `verifyOrgAccessToken`; DB session validation via `resolveSocketPrincipal` (staff or customer) |
| `socketRooms.ts` | Server-side room names + branch scope from DB (`assertBranchAccess` rules) |
| `socketConnection.ts` | Join authorized rooms only; disconnect client attempts to `join` / `join_room` |
| `socketEvents.ts` | Typed future contracts (`order.placed`, …) — **not emitted** in Phase 1 |
| `socketTypes.ts` | `AuthenticatedSocketData` on `socket.data` |

**Server integration:** `src/index.ts` calls `initializeSocketIo(server)` after `app.listen`. `src/shutdown.ts` calls `closeSocketIo()` before HTTP `server.close()`.

**No Redis:** single-node in-memory adapter (Phase 2+ scaling uses Redis adapter when needed).

### 41.2 Client connection (handshake)

| Surface | Auth |
|---------|------|
| ERP staff | Same organization access JWT as REST (`ADMIN` / `MANAGER` / `EMPLOYEE`) |
| Flutter customer | Same organization access JWT as REST (`CUSTOMER`) |

**Credentials (never trust client-supplied userId / branchId / organizationId):**

- **Token:** `handshake.auth.token` or `Authorization: Bearer …` header (org access JWT only — refresh tokens rejected as invalid JWT).
- **Tenant (dev):** `handshake.auth.organizationSlug` or `X-Organization-Slug: dan-cafe` (same rules as HTTP; production uses API hostname).

**CORS:** Socket.IO uses `createCorsOptions()` — same allowed origins/headers as Express (`CORS_ALLOWED_ORIGINS`, built-in ERP/mobile dev origins).

### 41.3 Authorized rooms (server-assigned)

| Principal | Rooms joined |
|-----------|----------------|
| Customer | `org:{organizationId}:customer:{customerUserId}` |
| Staff | `org:{organizationId}:branch:{branchId}` for each authorized branch (`ADMIN` → all `ACTIVE` branches; `MANAGER`/`EMPLOYEE` → `staff_branch_assignments` only) |

Clients **cannot** subscribe to arbitrary rooms. Unauthorized `join` / `join_room` events disconnect the socket.

### 41.4 Order event contracts (Phase 2 — EMIT)

**Emitter:** `src/sockets/dispatchOrderSocketEvent.ts` (via `emitOrderSocketAfterCommit` in `src/modules/orders/orderSocketAfterCommit.ts`).

**Delivery:** **After** the order Prisma transaction commits (same success gates as FCM hooks — `created` / `changed` only). Socket failures do not roll back orders.

**Socket.IO event name** equals payload `event` (e.g. listen for `order.placed`).

**Payload (branch + customer receive identical JSON):**

| Field | Description |
|-------|-------------|
| `eventId` | Stable dedup key `order:{orderId}:{event}` (matches FCM idempotency pattern) |
| `event` | Event name (see table below) |
| `orderId` | Order UUID |
| `organizationId` | Resolved tenant id (from `req.tenant`, never client input) |
| `branchId` | From locked order row |
| `occurredAt` | ISO-8601 timestamp |
| `orderNumber` | **Optional.** On **`order.placed`** and **`order.cancelled`** (committed DB row). |
| `cancelledByActor` | **Optional.** On **`order.cancelled` only:** `CUSTOMER` or `STAFF`. |
| `cancellationSource` | **Optional.** On **`order.cancelled` only:** `DIRECT_CUSTOMER_CANCEL` or `APPROVED_CUSTOMER_REQUEST`. |

Older clients ignore unknown fields. Pending requests use `order.cancellation_requested` (no final cancel payload). Staff branch decline uses `order.branch_declined`. Staff-only cancellations without `cancellationSource` should not drive customer-cancel ERP alerts; clients that lack socket metadata must infer from order detail (`cancellationRequest.status === APPROVED` and/or CUSTOMER-actor `CANCELLED` status events), not from `status: CANCELLED` alone.

**Events emitted:**

| `event` | Order transition | FCM parity |
|---------|------------------|------------|
| `order.placed` | New order commit (`created: true`) | Yes |
| `order.branch_accepted` | Branch accept | Yes |
| `order.branch_declined` | Branch decline | Yes |
| `order.branch_timeout` | Lazy deadline finalization (`loadOrderDetailWithDeadlineEnforcement`) | Yes |
| `order.preparing` / `order.ready` | Fulfillment patch | Yes |
| `order.completed` | Pickup confirm | Yes |
| `order.cancelled` | Direct cancel or approved cancellation | Yes |
| `order.cancellation_requested` | Customer cancellation request created | No FCM (ERP sync) |
| `order.cancellation_rejected` | Staff rejects pending request | No FCM |

**Rooms:** each emission targets `org:{organizationId}:branch:{branchId}` and `org:{organizationId}:customer:{customerUserId}` once (no global broadcast).

**Reconnection:** clients must refresh order state via REST; Socket.IO is best-effort with no durable replay.

### 41.5 Environment

No new required variables. Reuses:

| Variable | Purpose |
|----------|---------|
| `ORG_JWT_SECRET`, `ORG_JWT_ISSUER`, `ORG_JWT_AUDIENCE` | Access token verification |
| `X-Organization-Slug` / hostname tenant rules | Same as REST (`TENANT_RESOLVER_MODE`, `NODE_ENV`) |
| `CORS_ALLOWED_ORIGINS` | Socket.IO CORS parity with Express |

### 41.6 Security notes & limitations

- Unauthenticated or wrong-tenant handshakes fail before `connection`.
- JWT roles are informational; staff branch scope and customer/staff principal type come from **DB** on connect.
- Logs include user id, org slug, principal kind, and room **count** — never tokens.
- **Single instance:** no cross-process fan-out until Redis adapter (Phase 2+).
- **No rate limiting** on socket handshake yet (future hardening).

### 41.7 Tests

`src/sockets/sockets.integration.test.ts`, `socketRooms.test.ts`, `socketAuth.test.ts` — staff/customer connect, auth failures, tenant mismatch, room isolation, multi-connection, init/shutdown.

### 41.8 Phase 5 — final audit (2026-11-09)

| Area | Result | Notes |
|------|--------|-------|
| JWT + tenant handshake | **PASS** | Missing/invalid/expired/wrong-audience/cross-org tokens rejected before `connection` |
| Room isolation | **PASS** | Staff → authorized branch rooms only; customers → own customer room only; no cross-principal rooms |
| Post-commit emits | **PASS** | All lifecycle services call `emitOrderSocketAfterCommit` only after successful Prisma `$transaction` + `created`/`changed` gates |
| Failed / rolled-back txs | **PASS** | No in-transaction emits; aborted txs return before socket hook |
| Payload / idempotency | **PASS** | Stable `eventId` `order:{orderId}:{event}`; clients dedupe |
| Connection state recovery | **PASS** | Server `connectionStateRecovery` enabled (2 min window); clients still refresh via REST |
| Shutdown | **PASS** | `closeSocketIo()` on process shutdown; idempotent `initializeSocketIo` |
| Security logging | **PASS** | Handshake helper never logs tokens |
| Multi-instance | **LIMITATION** | No Redis adapter — horizontal scale needs sticky sessions or Socket.IO Redis adapter |
| Automated verification | **PASS** | `npm test` 411 passed; `npm run build` OK |

**Production:** Same JWT/CORS/tenant env as REST; WSS behind TLS; single instance or sticky sessions until Redis adapter.

---

## 42. Dan Services — Phase 2 backend (2026-12-01)

### 42.1 Catalogue data

Tenant-scoped Prisma models: `DanServiceRoastery` (+ hours, display lines), `DanServiceCrop`, `DanServiceCorner`, `DanServiceCornerChoice`, `DanServicePackage`, `DanServiceCropsPage`. Migration: `prisma/organization/migrations/20261201120000_dan_services_catalogue/`. Idempotent runtime seed: `seedDanServicesCatalogue` (org seed + first customer read auto-seeds empty catalogues). Stable slug ids preserved (`brazil-cerrado`, `espresso`, etc.). Deactivate via `isActive`; enquiries keep JSON snapshots.

### 42.2 Enquiries

Existing `DanServiceEnquiry` unchanged structurally; validation reads live catalogue; snapshots allow inactive ids. Optional `Idempotency-Key` on customer POST (`DanServiceEnquiryIdempotencyKey`). Staff: `GET/PATCH /api/staff/services/enquiries` — **ADMIN**, **MANAGER** only; query `search` on reference, fullName, phoneE164. Status: `RECEIVED` → `IN_REVIEW` → `CLOSED`.

### 42.3 Admin catalogue APIs

Mount: `/api/admin/dan-services`. **Organization ADMIN** for writes; roastery GET also **MANAGER**. See `src/routes/admin/danServices.route.ts`.

### 42.4 Static vs dynamic content

`staticHubContent.ts` — hub, business, hospitality (bilingual, not DB). `getContent.service.ts` — async DB for roastery and catalogues.

### 42.5 OpenAPI

Master **1.29.0** (`node scripts/applyDanServicesOpenApi.mjs` refreshes Dan Services paths/schemas from `scripts/openapi-fragments/*`; then `npm run build` runs `openapi:sync`). Surfaces: `swagger/customer.openapi.json`, `swagger/erp.openapi.json`, `swagger.json`. Staff enquiry detail schema includes `drinkProducts`; admin catalogue PUT/PATCH bodies and list pagination are fully typed. `DanServiceEnquirySampleSnapshot` includes optional unified **`name`** (staff DTO + OpenAPI); legacy snapshots may use `nameEn`/`nameAr` only.

### 42.6 Further reading

`docs/DAN_SERVICES_FLUTTER_GUIDE.md` (customer contract). ERP catalogue UI is **Phase 3**.

### 42.7 Phase 5 — final audit (2026-12-01)

| Area | Automated | Notes |
|------|-----------|--------|
| Eight enquiry types + validation | **PASS** | `createEnquiry.service.test.ts`, `createEnquiry.validation.test.ts` |
| Idempotency + concurrent submit (mock) | **PASS** | In-memory Prisma mock; DB uniqueness validated via optional integration |
| Customer ownership + staff list/search/status | **PASS** | `listEnquiries.service.test.ts` |
| Catalogue seed stability | **PASS** | `seedCatalogue.test.ts`, `getContent.service.test.ts` |
| OpenAPI 1.29.0 | **PASS** | `openApiSurfaces.test.ts`; `npm run build` |
| Live DB tenant / role / catalogue CRUD | **OPTIONAL** | `danServices.integration.test.ts` when `DAN_SERVICES_INTEGRATION=1` |

Manual E2E checklist: `docs/DAN_SERVICES_TESTING_GUIDE.md`.

### 42.8 Roastery hours simplification — backend Phase 1 (2026-12-06)

| Area | Behaviour |
|------|-----------|
| **Source of truth** | `dan_service_roastery_hours` (`DanServiceRoasteryHour`) |
| **Customer `hoursDisplayEn/Ar`** | Generated in `formatRoasteryHoursDisplay` (grouped weekdays, EN/AR wall-clock; `timezone` on payload, default Asia/Riyadh) |
| **Customer DTO** | `toCustomerRoasteryDto` — OpenAPI-aligned (`hoursDisplayEn/Ar`; no legacy `hoursDisplay` keys) |
| **Admin GET** | `toAdminRoasteryDto` — computed display + `isActive` + DB `hoursDisplayLines` for legacy ERP |
| **Admin PUT** | `buildRoasteryScalarUpdate` — partial scalars; omitted marketing/source/notice fields unchanged; `hours` / `hoursDisplayLines` only when present in body |
| **OpenAPI** | Fragments updated; `applyDanServicesOpenApi.mjs` + `openapi:sync` |

Tests: `roasteryHoursDisplay.test.ts`, `catalogueDto.test.ts`, `roasteryUpdate.test.ts`, `danServices.schema.test.ts` (roastery partial body).

### 42.10 Simplification final audit — Phase 4 (2026-12-06)

| Area | Result |
|------|--------|
| Customer OpenAPI **1.30.0** | `googleListingNameEn` + `googleListingNameAr` required on `DanServicesRoasteryData`; `googleListingName` retained for older clients |
| Flutter client | `generate_sources.sh`; standard `getDanServicesRoastery` (no raw Dio parse) |
| ERP client | `swagger.json` v1.30.0 + `npm run generate-api` |
| Manual checklist | `docs/DAN_SERVICES_SIMPLIFICATION_MANUAL_REGRESSION.md` |

### 42.9 Enquiry detail audit (2026-12-03)

| Area | Automated | Notes |
|------|-----------|--------|
| Staff GET serialization (8 types + sample) | **PASS** | `enquiryDto.test.ts`, `listEnquiries.service.test.ts` |
| OpenAPI apply + sync + ERP codegen | **PASS** | `applyDanServicesOpenApi.mjs` → `erp.openapi.json` → ERP `swagger.json` / `generate-api` |
| Full backend regression | **PASS** | `npm test` (**463**), `npm run build` |
| Live DB integration | **NOT RUN** | `DAN_SERVICES_INTEGRATION=1` refused when URL is dev `dan_cafe` (requires `*_test` database) |

---

### 42.11 Customer product favourites (2026-12-09)

| Area | Detail |
|------|--------|
| **Schema** | `customer_product_favourites` (`CustomerProductFavourite`) — per customer + product, unique `(customer_user_id, product_id)`, cascade on user/product delete |
| **Migration** | `prisma/organization/migrations/20261209120000_customer_product_favourites/migration.sql` |
| **APIs** | `GET/POST /api/customer/favourites`, `DELETE /api/customer/favourites/{productId}`; list requires `branchId` query for branch availability/pricing |
| **Menu** | `CustomerMenuProduct.isFavourite`; optional auth on `GET .../menu`, `.../products/latest`, `.../products/best-selling` via `optionalOrgAccessJwtMiddleware` + `optionalCustomerMiddleware` |
| **OpenAPI** | Customer contract **1.31.0**; fragment `scripts/openapi-fragments/customerFavourites.*` + `scripts/applyCustomerFavouritesOpenApi.mjs` |
| **Tests** | `customerFavourites.service.test.ts`; menu regression in existing branch menu tests |

---

*End of master technical documentation (v1.43.3 — customer product favourites).*