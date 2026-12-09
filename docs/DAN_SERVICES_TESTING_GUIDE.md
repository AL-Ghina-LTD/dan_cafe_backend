# Dan Services — End-to-End Testing Guide (OpenAPI 1.30.0)

Use this guide for Phase 5 verification across **backend**, **ERP**, and **Flutter customer app**.  
**Never** point tests at production or shared dev databases unless explicitly labelled.

---

## 1. Environment setup

| Component | Requirement |
|-----------|-------------|
| Backend | Node 20+, PostgreSQL **isolated test DB**, `npm run prisma:migrate:organization` |
| ERP | Node 20+, `VITE_API_BASE_URL` → backend |
| Flutter | Flutter 3.13+, `assets/env` with API URL + org slug |
| Contract | Customer / ERP swagger **1.30.0** synchronized |

**Backend automated tests (default):** `cd dan_cafe_backend && npm test` — in-memory Prisma mocks; no DB required.

**Optional live DB integration:** Set `DAN_SERVICES_INTEGRATION=1` and `ORGANIZATION_DATABASE_URL` to an **isolated** DB whose URL contains `test` or `_test` (e.g. `dan_cafe_test`). Refuses `dan_cafe` dev data. (Not run in CI by default.)

**ERP dev API target:** Set `VITE_API_BASE_URL` to the **same origin:port as your running backend** (Vite proxies `/api` there). Example: backend `PORT=3003` → `VITE_API_BASE_URL=http://localhost:3003` in `.env.local`.

---

## 2. ERP catalogue management

| # | Steps | Expected |
|---|--------|----------|
| C-1 | Sign in as **ADMIN** → Dan Services → Roastery | Edit contact fields, timezone, **Active**, compact weekly hours (closed toggles + times); save partial PUT (no legacy title/notice/display lines); customer `hoursDisplayEn/Ar` computed server-side |
| C-2 | Crops / Corners / Packages | Create, reorder, deactivate item |
| C-3 | ERP nav | No **Crops Page Settings** (Flutter localizes collection chrome); `/dan-services/crops-page` route removed |
| C-4 | Sign in as **MANAGER** | Enquiries + Roastery read only; no crop edit |
| C-5 | Sign in as **EMPLOYEE** | No Dan Services menu entries |

---

## 3. Mobile — eight enquiry types

Submit each while signed in. Expect **RECEIVED**, reference `DS-YYYY-NNNNN`, illustrative disclaimer.

| Type | Key fields to verify |
|------|---------------------|
| SUPPLY | businessName, productsAndQuantities |
| COLLABORATION | ideaAndGoals |
| FRANCHISE | franchiseTypeAndLocation |
| CAREERS | email required, optional https CV |
| CROP_SUPPLY | quantityKg, brewingMethod |
| CORNER | cornerId, occasion, venue, startsAt (future), cups, menu drink UUIDs |
| PACKAGE | package cornerId, same event fields |
| SMALL_ORDER | no cornerId; event fields + drinks |

**Failures:** field-level 400 JSON; no silent success.

---

## 4. Guest authentication & draft persistence

| # | Steps | Expected |
|---|--------|----------|
| G-1 | Open form as guest (if enabled) or sign out mid-flow | Form data preserved when returning from login |
| G-2 | Review → Confirm & submit without session | Login screen; after OTP, submission completes |
| G-3 | Retry submit with network blip | Same `Idempotency-Key`; single enquiry row |

---

## 5. ERP enquiry management

| # | Steps | Expected |
|---|--------|----------|
| E-1 | List enquiries | Filter by type/status; pagination |
| E-2 | Open detail (e.g. CORNER **DS-2026-00005**) | Customer + timestamps + type-specific rows (ERP uses `Descriptions` **items** + `enquiryDetailPresentation.js`); all **8** types; drink names; sample snapshot (`name` or `nameEn`/`nameAr`) |
| E-3 | Status | RECEIVED → IN_REVIEW → CLOSED; customer app shows localized status |

---

## 6. Customer request history

| # | Steps | Expected |
|---|--------|----------|
| H-1 | Account → **My service requests** | Paginated list, pull-to-refresh |
| H-2 | Open detail | Reference, type, status, submitted fields |
| H-3 | Sign out / other account | Previous user history not visible |

---

## 7. Catalogue ↔ app sync

| # | Steps | Expected |
|---|--------|----------|
| S-1 | Deactivate all crops in ERP | App collection: empty state (no sample cards) |
| S-2 | Edit crop price EN/AR | App shows updated strings after reload |
| S-3 | Roastery API down / error | App: retry UI; **no** hard-coded phone/address/hours as truth |
| S-4 | Event drinks | Only non-bakery branch menu UUIDs selectable; `demo-*` rejected |

---

## 8. Tenant isolation & roles (backend)

| # | Scenario | Expected |
|---|----------|----------|
| T-1 | Customer A lists enquiries | Only A’s rows |
| T-2 | Wrong `X-Organization-Slug` | 404 / tenant error |
| T-3 | Staff roles | ADMIN full catalogue; MANAGER enquiries+roastery read; EMPLOYEE denied |

---

## 9. Arabic & English

- Switch app language; hub/catalogue strings follow API `*En`/`*Ar`.
- RTL layout on hub, forms, review, history.
- ERP forms save both locales.

---

## 10. Automated commands (regression)

```bash
# Backend
cd dan_cafe_backend && npm run prisma:validate && npm test && npm run build

# ERP
cd dane_cafe_erp_frontend && npm test && npm run build

# Flutter
cd dan_cafe_new_app && flutter test && flutter analyze && flutter build apk --debug
flutter build ios --no-codesign   # macOS only
```

**Dan Services–focused Flutter tests:** `dan_service_enquiry_mapper_test.dart`, `dan_services_flow_test.dart`, `dan_services_roastery_fallback_test.dart`.

**Dan Services backend unit tests:** `createEnquiry.service.test.ts`, `listEnquiries.service.test.ts`, `enquiryDto.test.ts`, `danServices.schema.test.ts`, `openApiSurfaces.test.ts` (version 1.30.0).

**Phase 4 simplification manual regression:** [`DAN_SERVICES_SIMPLIFICATION_MANUAL_REGRESSION.md`](./DAN_SERVICES_SIMPLIFICATION_MANUAL_REGRESSION.md).

**ERP contract sync (after backend OpenAPI change):**

```bash
cd dan_cafe_backend && node scripts/applyDanServicesOpenApi.mjs && npm run openapi:sync
cp swagger/erp.openapi.json ../dane_cafe_erp_frontend/swagger.json
cd ../dane_cafe_erp_frontend && npm run generate-api
```

**ERP Dan Services presentation tests:** `enquiryDetailPresentation.test.js` (8 enquiry types, Riyadh `formatDateTime`, sample name fallbacks).

---

## 11. Migrations

Apply organization migrations before manual ERP/catalogue tests:

```bash
cd dan_cafe_backend
npm run prisma:deploy:organization
```

Dan Services tables: crops, corners, packages, corner choices, roastery, enquiries, idempotency keys.

---

## 12. Production release readiness

- [ ] All automated suites green on release branch  
- [ ] OpenAPI 1.30.0 published and clients regenerated  
- [ ] Manual checklist sections 2–9 executed on staging  
- [ ] No outstanding Sev-1/2 Dan Services defects  
- [ ] Ops: seed script does not overwrite admin-edited catalogue on redeploy (verify `seedCatalogue` behaviour in staging)

**Not in scope:** production deployment (by policy).