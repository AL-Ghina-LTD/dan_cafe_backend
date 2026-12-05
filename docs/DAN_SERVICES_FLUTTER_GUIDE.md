# Dan Services — Flutter Integration Guide

OpenAPI version: **1.29.0**  
Tag: **DanServices**  
Swagger UI (local): http://localhost:3001/api-docs → select **Customer**

> **Status:** Runtime APIs are live. **Catalogue content (crops, corners, corner choices, packages, roastery)** is tenant-scoped in the database with bilingual `*En` / `*Ar` fields. Hub, business and hospitality navigation tiles remain static bilingual copy in the backend (not CMS). Call with `X-Organization-Slug: dan-cafe` (local/ngrok).

## 1. Shared conventions

| Topic | Rule |
|--------|------|
| Base URL (local) | `http://localhost:3001` |
| Tenant header | `X-Organization-Slug: dan-cafe` (local). Production resolves tenant from API hostname. |
| Content type | `application/json` only |
| Localization | **Dynamic catalogue** returns `nameEn`/`nameAr` (and matching field pairs). **Static hub** sections use the same pattern. Pick EN or AR in Flutter from these fields; there is no `?lang=` switch. |
| Money | Decimal **string** + `currencyCode: "SAR"` (e.g. `"140.00"`) |
| Success | `{ "success": true, "message": "...?", "data": { ... } }` |
| Error | `{ "success": false, "error": "STABLE_CODE", "message": "..." }` |
| Pagination | `{ page, limit, total, totalPages, hasNextPage }` — `limit` max **50** |
| Auth | Content GETs: **no** bearer (same as `GET /api/branches`). Enquiry POST + own reads: `Authorization: Bearer <CUSTOMER JWT>` |

### Do not treat as commerce

- Sample prices are **illustrative** (`illustrative: true`) — not quotes or order totals.
- Roastery is **not** a pickup branch (`isPickupBranch` is always `false`). Do not show it in branch/pickup pickers.
- No payment, order, invoice, booking confirmation, or file upload for Services.

---

## 2. UI chrome that stays in the app (not API)
Keep these strings local (preview / review screens):

| Key | EN | AR |
|-----|----|----|
| Review title | Review details | مراجعة التفاصيل |
| Review headline | Your request, your way. | طلبك، كما تريده. |
| Review button | Review preview request | مراجعة الطلب التجريبي |
| Back button | Back to edit request | العودة لتعديل الطلب |
| Form footer | Preview only. Information stays in the form and is not sent to Dan. | معاينة فقط. تبقى المعلومات داخل النموذج ولا تُرسل إلى دان. |
| Event footer | No package price or confirmed booking is offered here. | لا يُعرض هنا سعر باقة ولا حجز مؤكد. |
| Careers footer | This is a career-interest form, not a list of vacancies. No files are uploaded. | هذا نموذج اهتمام وظيفي، وليس قائمة شواغر. لا يتم رفع أي ملفات. |
| Review footer | Nothing has been sent. This is an in-app preview only, not a booking, job application, or financial commitment. | لم يُرسل شيء. هذه معاينة داخل التطبيق فقط، وليست حجزًا أو طلب توظيف أو التزامًا ماليًا. |

**Review screen behaviour:** display what the user typed → return to form. It does **not** call the API. Submit only happens when you call `POST /api/customer/services/enquiries` after the user confirms (outside the pure preview flow, or when you switch preview off).

---

## 3. Content APIs (public — tenant header only)

### 3.1 Hub

`GET /api/customer/services`

Home card + section tiles (`BUSINESS`, `ROASTERY`, `HOSPITALITY`, `CAREERS`).

### 3.2 Business

`GET /api/customer/services/business`

Enquiry entry points: `SUPPLY`, `COLLABORATION`, `FRANCHISE`.

### 3.3 Roastery

`GET /api/customer/services/roastery`

Location, hours, map (`latitude`, `longitude`, `mapsUrl`).  
Actions in UI:

- Coffee collection → crops catalogue  
- Custom supply → enquiry type `CROP_SUPPLY`  
- View map → use coords / `mapsUrl` (pin is roastery, not a cafe branch)

### 3.4 Crops

| Method | Path |
|--------|------|
| `GET` | `/api/customer/services/crops` |
| `GET` | `/api/customer/services/crops/{id}` |

Every crop: whole bean, 1 kg, `illustrative: true`.  
Seed ids: `brazil-cerrado`, `ethiopia-sidamo`, `colombia-huila`, `house-blend`.

**“Use as a starting point”** → open `CROP_SUPPLY` with:

- `sampleType: "CROP"`
- `sampleId` = crop id  
- `preferredCrop` = crop `name` (or Flutter’s localized label if preferred)  
- `brewingMethod` = crop `brew`  
- `quantityKg: 1`

### 3.5 Hospitality hub

`GET /api/customer/services/hospitality`

Tiles: `CORNERS`, `PACKAGES`, `SMALL_ORDER`.

### 3.6 Corners

| Method | Path |
|--------|------|
| `GET` | `/api/customer/services/corners` |
| `GET` | `/api/customer/services/corners/{id}` |
| `GET` | `/api/customer/services/corner-choices` |

Catalogue ids: `espresso`, `brew-bar`, `signature`.  
Form chips also include unpriced: `dan-booth`, `custom`.

**“Use as a starting point”** → `CORNER` with `sampleType: "CORNER"`, `sampleId` + `cornerId` = that corner.

### 3.7 Packages

| Method | Path |
|--------|------|
| `GET` | `/api/customer/services/packages` |
| `GET` | `/api/customer/services/packages/{id}` |

| Package id | Prefill `cupCount` | Prefill `cornerId` |
|------------|--------------------|--------------------|
| `gathering` | 50 | `brew-bar` |
| `occasion` | 100 | `espresso` |
| `celebration` | 200 | `signature` |

**“Use as a starting point”** → `PACKAGE` with `sampleType: "PACKAGE"`, `sampleId`, `cupCount`, `cornerId`, and notes (see §5.4).

---

## 4. Drinks for event enquiries (reuse menu — no second menu)

Use existing endpoints:

- `GET /api/branches/{branchId}/menu/categories`
- `GET /api/branches/{branchId}/menu`

### Contract additions for Services

`CustomerMenuProduct` includes:

- `categoryId` (uuid)
- `categoryCode` (string)

Optional query on menu:

```http
GET /api/branches/{branchId}/menu?excludeCategoryCodes=bakery&excludeCategoryCodes=pastry
```

Exclude categories/names containing (case-insensitive):  
`bakery`, `pastry`, `dessert`, `cake`, `sweet`, `croissant`, `cookie`, `مخبز`, `مخبوز`, `حلويات`, `كيك`, `معجن`, `بيكري`, `حلى`, `الحلي`.

UI: show **8** drinks first, then “Show all drinks” / “عرض كل المشروبات”.  
At least **one** drink product id is required on `CORNER`, `PACKAGE`, and `SMALL_ORDER`.

If menu is unavailable, keep the existing **local demo drink list** (do not seed those as Dan Services products). Exclude croissants/cake from that fallback.

---

## 5. Submit enquiry (authenticated)

```http
POST /api/customer/services/enquiries
Authorization: Bearer <CUSTOMER_ACCESS_TOKEN>
X-Organization-Slug: dan-cafe
Content-Type: application/json
Idempotency-Key: <optional-client-uuid-or-stable-key>
```

- **201** on success  
- Optional **`Idempotency-Key`** header: repeat POST with the same key and identical body returns the original enquiry (guards against network retries).
- Customer id comes from the **token** — ignore any customer id in the body  
- One endpoint for all eight `type` values

### 5.1 Types

`SUPPLY` | `COLLABORATION` | `FRANCHISE` | `CAREERS` | `CROP_SUPPLY` | `CORNER` | `PACKAGE` | `SMALL_ORDER`

### 5.2 Contact block (every type)

| Field | Rules |
|-------|--------|
| `fullName` | required, trimmed, max 200 |
| `phone` | required Saudi mobile; accept `05…`, `5…`, `9665…`, `+9665…`, `009665…`, Arabic-Indic digits; store E.164 `+9665XXXXXXXX` |
| `email` | required for **CAREERS** only; else optional; if present valid email, max 200 |
| `city` | required, max 120 |

### 5.3 Type-specific fields

**SUPPLY:** `businessName`, `productsAndQuantities` required; `extraDetails` optional  

**COLLABORATION:** `businessName`, `ideaAndGoals` required  

**FRANCHISE:** `businessName`, `franchiseTypeAndLocation` required; `budget` optional free text (not a charge)  

**CAREERS:** `preferredRole`, `experience` required; `cvUrl` optional (`https` + host with a `.`); no multipart upload. Role is free text (hint only, not an enum).  

**CROP_SUPPLY:** `businessName`, `quantityKg` (> 0), `brewingMethod` required; `preferredCrop`, `extraDetails` optional; optional `sampleType`/`sampleId`  

**CORNER / PACKAGE / SMALL_ORDER (event block):**

| Field | Rules |
|-------|--------|
| `occasion` | required, max 300 |
| `venue` | required, max 500 |
| `startsAt` | required ISO 8601 Asia/Riyadh; date today … today+730; datetime **strictly in the future** |
| `cupCount` | required integer 1…10000 |
| `drinkProductIds` | required array, min 1, non-bakery menu product UUIDs |
| `notes` | optional, max 4000 |
| `cornerId` | required for **CORNER** (`dan-booth` \| `custom` \| `espresso` \| `brew-bar` \| `signature`); for **PACKAGE** send package’s `cornerId`; **omit** for **SMALL_ORDER** |
| `sampleType` / `sampleId` | when opened from a corner or package sample |

### 5.4 Sample notes (when using a starting point)

EN: `Starting point: {name} · illustrative {price} SAR · not a quote.`  
(+ ` Corner: {corner}.` when corner known)

AR: `نقطة بداية: {name} · سعر توضيحي {price} ر.س · ليس عرض سعر.`  
(+ ` الكورنر: {corner}.` when corner known)

Whenever `sampleId` is present, server stores `illustrative: true`, `isQuote: false`, and a price snapshot (not an order total).

### 5.5 Example bodies

**SUPPLY**

```json
{
  "type": "SUPPLY",
  "fullName": "Lina Al Harbi",
  "phone": "+966512345678",
  "email": "lina@example.com",
  "city": "Riyadh",
  "businessName": "North Cafe",
  "productsAndQuantities": "Brazil 10 kg",
  "extraDetails": null
}
```

**CROP_SUPPLY** (from `brazil-cerrado`)

```json
{
  "type": "CROP_SUPPLY",
  "fullName": "Lina Al Harbi",
  "phone": "+966512345678",
  "email": null,
  "city": "Riyadh",
  "businessName": "North Cafe",
  "quantityKg": 1,
  "brewingMethod": "Espresso & milk",
  "preferredCrop": "Brazil · Cerrado",
  "extraDetails": null,
  "sampleType": "CROP",
  "sampleId": "brazil-cerrado"
}
```

**CORNER**

```json
{
  "type": "CORNER",
  "fullName": "Lina Al Harbi",
  "phone": "+966512345678",
  "email": null,
  "city": "Riyadh",
  "cornerId": "espresso",
  "occasion": "Office opening",
  "venue": "Olaya, Riyadh",
  "startsAt": "2026-12-15T18:00:00+03:00",
  "cupCount": 80,
  "drinkProductIds": ["<menu-product-uuid>"],
  "notes": "Starting point: Espresso corner · illustrative 1200.00 SAR · not a quote.",
  "sampleType": "CORNER",
  "sampleId": "espresso"
}
```

**CAREERS**

```json
{
  "type": "CAREERS",
  "fullName": "Lina Al Harbi",
  "phone": "+966512345678",
  "email": "lina@example.com",
  "city": "Riyadh",
  "preferredRole": "Barista",
  "experience": "Two years on espresso.",
  "cvUrl": "https://example.com/cv"
}
```

### 5.6 201 response

```json
{
  "success": true,
  "message": "Enquiry received",
  "data": {
    "id": "<uuid>",
    "reference": "DS-2026-00001",
    "type": "SUPPLY",
    "status": "RECEIVED",
    "illustrative": true,
    "isQuote": false,
    "isBooking": false,
    "submittedAt": "2026-11-29T12:00:00+03:00"
  }
}
```

Status enum: `RECEIVED` | `IN_REVIEW` | `CLOSED` (new rows start at `RECEIVED`).

### 5.7 Errors

- **400** `VALIDATION_ERROR` (+ optional `fields` map): bad phone/email, past `startsAt`, unknown `sampleId` / `cornerId` / `drinkProductId`, bakery drink id, non-https `cvUrl`, etc.
- **401 / 403**: missing or non-CUSTOMER token

---

## 6. Read own enquiries (authenticated)

| Method | Path |
|--------|------|
| `GET` | `/api/customer/services/enquiries` |
| `GET` | `/api/customer/services/enquiries/{id}` |

Optional query: `page`, `limit`, `type`, `status`.  
Returns contact + type-specific fields + sample snapshot + drink ids + status.  
(No history screen in the app yet — optional to wire later.)

---

## 7. Suggested Flutter wiring order

1. Models from Customer OpenAPI (`DanServices*` schemas) or hand-map to existing bilingual patterns.  
2. Public content clients for hub → business / roastery / hospitality → catalogues.  
3. Keep forms + review as local state; review does not POST.  
4. On real submit: `POST .../enquiries` with CUSTOMER bearer.  
5. Event drinks: branch menu + `excludeCategoryCodes` / `categoryCode` filter; fallback to local demo list.  
6. Feature-flag or try/catch: if Services APIs unavailable, keep current local preview behaviour.

---

## 8. Endpoint checklist

| Auth | Method | Path |
|------|--------|------|
| Public | GET | `/api/customer/services` |
| Public | GET | `/api/customer/services/business` |
| Public | GET | `/api/customer/services/roastery` |
| Public | GET | `/api/customer/services/crops` |
| Public | GET | `/api/customer/services/crops/{id}` |
| Public | GET | `/api/customer/services/hospitality` |
| Public | GET | `/api/customer/services/corners` |
| Public | GET | `/api/customer/services/corners/{id}` |
| Public | GET | `/api/customer/services/corner-choices` |
| Public | GET | `/api/customer/services/packages` |
| Public | GET | `/api/customer/services/packages/{id}` |
| CUSTOMER | POST | `/api/customer/services/enquiries` |
| CUSTOMER | GET | `/api/customer/services/enquiries` |
| CUSTOMER | GET | `/api/customer/services/enquiries/{id}` |
| Existing | GET | `/api/branches/{branchId}/menu` (+ `excludeCategoryCodes`) |
| Existing | GET | `/api/branches/{branchId}/menu/categories` |

Staff inbox (`/api/staff/services/enquiries*`, **ADMIN** or **MANAGER**) is ERP-only — not used by the customer Flutter app. Supports `search` (reference, name, phone), `type`, `status`, pagination. Catalogue management: `/api/admin/dan-services/*` (**organization ADMIN** only) — Phase 3 ERP UI.

---

## 9. Swagger

- UI: http://localhost:3001/api-docs (definition: **Customer**)  
- Spec JSON: http://localhost:3001/api-docs/customer.json  
- Repo: `dan_cafe_backend/swagger.json` / `swagger/customer.openapi.json`
