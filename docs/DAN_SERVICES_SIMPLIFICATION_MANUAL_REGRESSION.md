# Dan Services Simplification — Manual Regression (Phase 4)

Run after automated suites are green. OpenAPI **1.30.0**. Stack: backend `PORT=3003`, ERP `VITE_API_BASE_URL` aligned, Flutter against same tenant.

## A. Customer app (Flutter)

| # | Steps | Expected |
|---|--------|----------|
| M-1 | EN → Dan Services → Coffee Collection | Title/headline from app copy (`ServicesCopy`); crop cards/prices from API |
| M-2 | Roastery screen | Marketing lines from copy; phone, address, map, **Arabic Google listing name** when locale AR |
| M-3 | Roastery hours | Structured grouping (e.g. Sun–Thu, Fri closed, Sat); no hardcoded hours if API fails |
| M-4 | Submit one enquiry per type (spot-check 2–3) | RECEIVED, idempotency on retry, auth gate unchanged |

## B. ERP

| # | Steps | Expected |
|---|--------|----------|
| M-5 | ADMIN → Dan Services nav | No **Crops Page Settings**; Coffee Crops catalogue still present |
| M-6 | Roastery save | Only contact, timezone, active, weekly hours sent; legacy title/notice not editable |
| M-7 | MANAGER → Roastery | Read-only form; enquiries still accessible |
| M-8 | EMPLOYEE | No Dan Services menu |

## C. Backward compatibility (optional smoke)

| # | Steps | Expected |
|---|--------|----------|
| M-9 | `GET /api/customer/services/roastery` | `googleListingName`, `googleListingNameEn`, `googleListingNameAr`, legacy `titleEn`/`noticeEn` still present |
| M-10 | ERP PUT roastery with a legacy-only field (API client) | Still accepted; omitted fields not cleared |

## D. Hours parity

Compare customer API `hoursDisplayEn` with in-app formatted lines for the same roastery row (should match seed: `Sunday–Thursday 9 am–5 pm`, `Friday closed`, `Saturday 9 am–2 pm`).