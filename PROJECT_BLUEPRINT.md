# Litremark Operations Intelligence — Technical Blueprint & Progress Log

> **Status:** Working front-end demo. See section 7 for what is done and what is next.
> **Environment label:** DEMO. The app generates its own records and is not connected to any live system.
> This file is the source of truth for architectural decisions. Update it at the end of every session.

---

## 1. Discovery findings

### 1.1 Company profile

Litremark is the name of the product. The demo models a Nigerian petroleum haulage operator that moves PMS, AGO, ATK, LPG and CNG between depots and customers. The app generates the fleet, depot, trip and risk records.

Delivery process modelled: Order Placement → Route Planning → Dispatch → Tracking → Delivery & Confirmation.

### 1.2 Brand

Logo files are in `public/brand/`. Palette: ink #1C2321, aluminium #DBE2DF, placard orange #F07D1A, depot green #00664A. Typeface: Overpass. Tokens are in `src/index.css`.

### 1.3 Environment

- Project directory: **empty (greenfield)**. Nothing to extend or protect.
- Toolchain: Node 22, npm 10, Python 3.12. npm registry is reachable, so dependency installs work.
- Decision: fresh Vite + React + TypeScript project using the stack you specified.

### 1.4 Domain observations that shape the design

1. **CNG and LPG are gases.** Litres do not apply cleanly. Products carry a `unit` (L for PMS/AGO/ATK, kg or tonnes for LPG, scm/kg for CNG) and variance is computed in the product's own unit.
2. **Litremark is a risk and intelligence layer**, not a replacement for transactional dispatch. An import adapter boundary (CSV/API) is planned; no integration is claimed.
3. **Quantity variance has legitimate causes** (temperature expansion, meter calibration, decanting differences). The model stores variance, an explanation, and an approver; it never labels a variance as loss.

---

## 2. Architecture

### 2.1 Stack (versions pinned at scaffold time after checking npm)

React 19, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, Lucide, Recharts, React Router, TanStack Table (+ TanStack Virtual for large tables), TanStack Query, React Hook Form + Zod, Dexie (IndexedDB), Leaflet + react-leaflet (OpenStreetMap tiles, no API key), jsPDF + jspdf-autotable (PDF export), Papa Parse (CSV), date-fns, Vitest + Playwright.

Why TanStack Query on top of the repositories: components consume `useVehicles()` style hooks; swapping IndexedDB for a REST API later changes only the repository adapter, not any component.

### 2.2 Layering

```
UI (pages, features, components)
  → hooks (TanStack Query wrappers)
    → services (business rules, no UI, no storage)
      → repositories (interfaces)
        → adapters: DexieAdapter (now) | HttpAdapter → PostgreSQL API (later)
```

Rules: components never touch Dexie; services never import React; KPIs are computed in `services/analytics` from repository data, never hardcoded.

### 2.3 Folder structure

```
src/
  app/                 router, providers, error boundaries, app shell
  config/              brand.tokens.ts, risk.config.ts, tolerances.config.ts, seed.config.ts
  components/
    ui/                shadcn primitives
    system/            Button variants, StatusBadge, KpiCard, DataTable, FilterBar,
                       DateRangePicker, SearchableSelect, ConfirmDialog, EmptyState,
                       Skeletons, PageHeader, Breadcrumbs, DemoBanner
    charts/            chart wrappers with shared theme
    map/               NigeriaMap, layers, popups
  features/
    dashboard/ fleet/ trips/ dispatch/ depots/ deliveries/ risks/ incidents/
    hsse/ actions/ compliance/ drivers/ maintenance/ assets/ reports/ kpis/
    submissions/ notifications/ users/ audit/ settings/
      (each: pages/, components/, hooks/, schemas.ts, columns.tsx)
  domain/
    types/             entity types, enums, state machines
    rules/             dispatchEligibility, riskScoring, variance, alertRules/*
  services/            one per aggregate + analytics, alertEngine, exportService, auditService
  data/
    repositories/      interfaces + DexieRepository base
    adapters/dexie/    schema, migrations, transactions
    seed/              seeded PRNG, generators per entity, presets, reset/reseed
  lib/                 utils, formatters (₦, km, L, WAT dates), permissions
public/                logo assets, Nigeria GeoJSON
docs/                  PROJECT_BLUEPRINT.md, DATA_MODEL.md, DECISIONS.md
```

### 2.4 Mock database design

- **Store:** Dexie database `tankora_demo` with one table per entity, indexes on foreign keys, status and date fields.
- **Referential integrity:** IndexedDB has no foreign keys, so the repository base class enforces them: `RESTRICT` (block delete with dependants, e.g. a vehicle with trips), `SET NULL`, or `CASCADE`, declared per relation in one `relations.ts`. All multi-record writes run in a Dexie transaction.
- **IDs:** human-readable prefixed IDs from a counter table (`VEH-0001`, `TRP-000231`, `INC-2026-0045`, `RSK-0012`, `CAP-0087`), plus internal UUIDs.
- **Deterministic seed:** `mulberry32(seed)` PRNG; same seed + preset → identical dataset. The seed anchors dates **relative to today**, so alerts, overdue items and trends always look current.
- **Presets (configurable in `seed.config.ts` and Settings):**

| Preset | Vehicles | Drivers | Depots | History | Approx. trips |
|---|---|---|---|---|---|
| Lite | 60 | 70 | 6 | 12 months | ~2,000 |
| **Standard (default)** | 150 | 170 | 6 | 18 months | ~6,000 |
| Full-scale reference | 750 | 800 | 6 | 18 months | ~30,000 |

- **Persistence:** user-created records survive refresh. Seed runs only when the DB is empty or the seed version changes (with a migration). **Settings → Developer → Reset & Reseed** wipes and regenerates, with confirmation.
- **Safeguards:** DEMO banner on every page; an `isSample` field on every generated record. Names, phone numbers, licences and plates are generated and belong to nobody. Plates follow the Nigerian pattern. Simulated GPS carries a `DEMO / SIMULATED` chip.
- **Preferences** (theme, sidebar state, last filters) go to localStorage. The operational dataset does not.

### 2.5 Security model (development)

- Mock login with seeded users per role, with a permanent "Development-only authentication" notice.
- RBAC: permission strings `module:action` (e.g. `risk:create`, `driver:view_sensitive`), role → permission map, `<RequirePermission>` route guards, `<Can>` component gates, and field-level masking (licence numbers, phone) unless `driver:view_sensitive`.
- Every service call re-checks permission, so the UI is not the only gate. This mirrors where a real backend must enforce it.
- Audit log written by `auditService` on create/update/delete/status change/approval/export/login/permission change, storing actor, action, entity, before/after diff and timestamp.
- Frontend-only auth is **not** production security. The README and Settings page say so.

### 2.6 Rule and alert engine

- Rule registry: each rule is `{ id, name, severity, evaluate(ctx): AlertCandidate[] }` with a stable **dedupe key** so alerts are not duplicated on every run.
- Runs on app start, after relevant writes, and on a manual "Re-run rules" button.
- Initial rules (all configurable thresholds): expired vehicle documents; PM overdue; licence expiring (30/60/90 days); trip exceeds expected duration by X%; variance beyond tolerance; route deviation in simulated GPS; high downtime; repeated incidents per vehicle in N days; high/critical incident awaiting investigation > N days; overdue actions; fuel-efficiency drop vs vehicle baseline; repeated delays per route/depot; overdue risk review.
- Alert lifecycle: Open → Acknowledged → In Progress → Resolved (with resolution notes) or Dismissed (with reason). Alerts generate notifications and can spawn a corrective action.
- **No AI/predictive claims.** The UI says "Rule-based".

### 2.7 Shared business rules (single implementation each)

- **Dispatch eligibility** (`domain/rules/dispatchEligibility.ts`): vehicle status Available; registration, insurance and roadworthiness valid; no open safety-critical defect; driver licence valid and employment active; driver not on another active trip. Returns a list of blocking reasons. Used by dispatch approval, Fleet page and Maintenance warnings.
- **Risk score:** `L × I`. Residual risk is assessed explicitly (residual L and I) rather than derived from an invented effectiveness multiplier; control effectiveness is a recorded rating that informs the assessor.
- **Severity bands (default, configurable):** 1–4 Low, 5–9 Medium, 10–16 High, 17–25 Critical. **This is a starting assumption to be confirmed against Litremark's own risk policy.**
- **Variance:** `loaded − delivered`, absolute and % of loaded, in the product unit; tolerance is configurable per product (0.5% to start with, to be replaced by contractual or policy values).

### 2.8 Workflows (state machines, transitions validated in services)

- Trip: Scheduled → Awaiting Approval → Loading → Dispatched → In Transit → Delayed ⇄ In Transit → Delivered; Cancelled; Under Investigation
- Incident: Reported → Under Review → Under Investigation → Action Required → Resolved → Closed
- Corrective action: Identified → Assigned → In Progress → Submitted for Review → Verified → Closed (reviewer cannot be the assignee)
- Submission: Draft → Submitted → Validation → Risk/Ops Review → Approved | Rejected → (Approved only) Operational Record
- Vehicle: Available, On Trip, Under Maintenance, Inactive, Out of Service, Suspended
- Reconciliation: Pending → Flagged → Explained → Approved

---

## 3. Data model

PK = string ID. FK relations are enforced in the repository layer. Every table also has `createdAt`, `updatedAt`, `createdBy`, `isSample`.

### 3.1 Identity & organisation
| Entity | Key fields | Relations |
|---|---|---|
| users | name, email, status, lastLogin | roleId→roles, departmentId→departments |
| roles | name, description | M:N permissions |
| permissions | key (`module:action`) | |
| role_permissions | roleId, permissionId | |
| departments | name, headUserId | |
| depots | name, state, city, lat, lng, capacity, managerUserId, status | |

### 3.2 Reference & parties
| Entity | Key fields |
|---|---|
| clients | name, type, contact |
| products | code (PMS/AGO/ATK/LPG/CNG), category (liquid/gas), unit, toleranceConfig |
| routes | originDepotId, destinationCity/state, distanceKm, expectedDurationH, waypoints |

### 3.3 Resources
| Entity | Key fields | Relations |
|---|---|---|
| vehicles | fleetId, plate, make, model, category, capacity, unit, compatibleProductIds[], status, mileageKm, gpsStatus, regExpiry, insuranceExpiry, roadworthyExpiry | depotId, currentDriverId |
| drivers | driverNo, name, phone, licenceNo, licenceClass, licenceExpiry, employmentStatus, medicalFitnessExpiry | depotId, departmentId, assignedVehicleId |
| training_records | type, issued, expires, provider | driverId |

### 3.4 Operations
| Entity | Key fields | Relations |
|---|---|---|
| trips | status, product, plannedQty, dispatchAt, expectedArrival, actualArrival, distanceKm, delayReason | vehicleId, driverId, assistantId?, originDepotId, clientId, routeId |
| dispatches | approvalStatus, approvedBy, eligibilityResult | tripId |
| deliveries | loadedQty, deliveredQty, varianceQty, variancePct, loadingAt, deliveredAt, confirmation | tripId, clientId, productId |
| reconciliations | status, explanation, approvedBy | deliveryId |
| gps_events | ts, lat, lng, speed, deviationFlag, `isSimulated=true` | vehicleId, tripId |
| maintenance_records | type (PM/corrective/inspection), status, scheduledAt, doneAt, cost₦, mileage, provider, defect, safetyCritical, nextDueDate, nextDueKm | vehicleId |

### 3.5 Risk, safety, compliance
| Entity | Key fields | Relations |
|---|---|---|
| risks | title, category, L, I, inherentScore, controls, controlEffectiveness, residualL, residualI, residualScore, level, status, reviewDate | ownerUserId, departmentId |
| risk_assessments | date, L, I, residual L/I, notes (history for trends) | riskId |
| risk_mitigation_actions | description, status, dueDate | riskId, correctiveActionId? |
| incidents | category, severity, occurredAt, location, lat, lng, description, immediateAction, financialImpact₦, status | vehicleId?, driverId?, tripId?, depotId?, reportedBy |
| incident_investigations | rootCause, findings, investigator, startedAt, completedAt | incidentId |
| corrective_actions | source (incident/risk/alert/audit), priority, assignedAt, dueDate, progress%, evidence, status | sourceId, ownerUserId, reviewerUserId |
| compliance_documents | type, ref, issuedAt, expiresAt, status, reminderDays[] | entityType + entityId (vehicle/driver/depot), ownerDeptId |
| safety_inspections | type, date, score, findings | vehicleId?/depotId?, inspectorId |
| hsse_records | kind (observation/near-miss/toolbox/PPE/spill/emergency) | depotId?, driverId? |

### 3.6 Platform
| Entity | Key fields |
|---|---|
| alerts | type, ruleId, severity, relatedEntity, dedupeKey, status, ownerId, recommendedAction, resolutionNotes |
| notifications | type, userId, entityRef, readAt |
| submissions | department, formType, payload, status, validationIssues[], reviewerId, decisionNote |
| audit_logs | actor, action, entityType, entityId, before, after, ts |
| attachments | ownerEntity, name, mime, size, blob (size-capped) |
| settings, counters | config values, ID counters |

### 3.7 Key relationships
`trip → vehicle, driver, depot, client, route` · `delivery → trip → reconciliation` · `incident → vehicle/driver/trip/depot → investigation → corrective_action` · `risk → assessments, mitigation → corrective_action` · `compliance_document → vehicle|driver|depot` · `alert → any entity → notification, corrective_action` · `submission (approved) → creates operational record`

Deletion policy examples: vehicle with trips → RESTRICT (offer "Deactivate"); depot with vehicles → RESTRICT; user who owns actions → block, offer reassignment.

---

## 4. Navigation → routes

| Sidebar item | Route | Notes |
|---|---|---|
| Executive Dashboard | `/` | KPIs, attention panel, alerts |
| Operations Overview | `/operations` | map + live-state summary (simulated) |
| Fleet Management | `/fleet`, `/fleet/:id` | profile tabs: Overview, Documents, Trips, Maintenance, Incidents, Performance, History |
| Trip Monitoring | `/trips`, `/trips/:id` | register, map, delay analysis |
| Dispatch Management | `/dispatch` | create, eligibility check, approval queue |
| Depot Operations | `/depots`, `/depots/:id` | comparison view |
| Delivery & Reconciliation | `/deliveries` | variance review |
| Risk Register | `/risks`, `/risks/:id` | 5×5 heatmap |
| Incident Management | `/incidents`, `/incidents/new`, `/incidents/:id` | investigation workflow |
| HSSE & Safety | `/hsse` | |
| Corrective Actions | `/actions` | kanban + table |
| Compliance Management | `/compliance` | expiry calendar |
| Driver Management | `/drivers`, `/drivers/:id` | masking by permission |
| Maintenance Management | `/maintenance` | calendar, costs, downtime |
| Asset Management | `/assets` | non-vehicle assets (depot equipment, pumps, meters) |
| Reports & Analytics | `/reports` | CSV + PDF, printable management report |
| Performance Indicators | `/kpis` | KPI definitions, targets, trend |
| Data Quality & Submissions | `/submissions` | workflow + quality metrics |
| Notifications | `/notifications` | plus header dropdown |
| User Management | `/admin/users` | roles, permissions |
| Audit Logs | `/admin/audit` | filter, export |
| Settings | `/admin/settings` | scoring, tolerances, reference data, depots/departments, developer tools |

Also: `/login`, `/403`, `/404`, error boundary route.

Note: your page list has 15 pages and the sidebar has 21 items. Asset Management and Performance Indicators had no page spec, so I defined them: **Assets** = depot/non-vehicle equipment with inspection and calibration dates; **Performance Indicators** = KPI catalogue with target, actual, trend and RAG status. Please confirm or redirect.

---

## 5. Technical challenges and mitigations

| Challenge | Mitigation |
|---|---|
| No approved brand yet | Token file with placeholders |
| Map tiles need internet | Leaflet + OSM tiles with attribution; SVG fallback of Nigeria outline if tiles fail; simulated vehicles clearly flagged |
| Nigeria boundary data | Bundle a simplified state GeoJSON from an open dataset; verify licence before use |
| No FKs in IndexedDB | Repository-level relation rules + transactions + tests for restrict/cascade |
| Large tables at full-scale preset | TanStack Virtual, indexed queries, server-style pagination in the repository |
| Dexie schema changes | Versioned migrations; `seedVersion` forces reseed prompt rather than silent data loss |
| Derived metrics performance | Memoised selectors in `services/analytics`, date-range-scoped queries |
| PDF quality | jsPDF + autotable for tabular reports; print stylesheet for the management report |
| Dark theme vs brand | Light theme first; dark added only after brand tokens are confirmed |
| Attachments in IndexedDB | Size cap, blob storage only for demo, flagged as non-production |
| Time zone | All stored as UTC ISO; displayed in Africa/Lagos; `en-NG` formatting for ₦ |
| Test coverage | Vitest for rules, scoring, state machines, relations; Playwright smoke tests per module |

---

## 6. Phased plan

Each phase ends with a build that runs, a self-check against its definition of done, and an update to Section 7.

**Phase 2 — Foundation** (next)
Scaffold Vite/TS/Tailwind/shadcn; brand tokens; app shell (sidebar, header, breadcrumbs, DEMO banner); router with permission guards; design-system components (button variants, KpiCard, StatusBadge, DataTable, FilterBar, dialogs, toasts, skeletons, empty states); Dexie schema, repository base, relations, audit service, seed engine with Lite/Standard presets and reset/reseed; mock login and RBAC. *Done when:* every sidebar route renders inside the shell, seed runs, data persists across refresh, a sample CRUD (Departments/Depots) works end to end.

**Phase 3 — Core operations**
Executive Dashboard (derived KPIs, date/depot filters), Fleet (directory, profile tabs, add/edit/deactivate, export), Trips + Dispatch (eligibility, approval workflow), Deliveries & Reconciliation (variance, explanation, approval), Nigeria map with simulated vehicles.

**Phase 4 — Risk & safety**
Risk register + 5×5 heatmap + assessments, Incidents + investigation, HSSE, Maintenance, Compliance, Corrective actions (cross-linked to risks, incidents, alerts).

**Phase 5 — Supporting modules**
Drivers, Depots, Assets, Reports (CSV/PDF/printable), KPIs, Submissions with quality checks, Admin (users, roles, settings, audit).

**Phase 6 — Intelligence**
Alert engine and rules, notification generation, cross-module exceptions, management-attention panel.

**Phase 7 — QA & hardening**
Unit and e2e tests, permission matrix tests, responsive pass (mobile/tablet), accessibility pass, performance pass at Full-scale preset, README, final fixes.

---

## 7. Progress log

| Date | Phase | Summary |
|---|---|---|
| 2026-12-13 | 1 | Discovery done; project dir empty; blueprint written. |
| 2026-12-14 | 2 + part of 3/4 | Foundation built and tested (see below). User asked for faults, shortage and fuel-theft data; added as first-class entities. |

### Build status (2026-12-14)
**Working:** app shell, role-based access (11 roles, 25 routes), Dexie data layer with audit log and delete-restrict checks, deterministic seed (Lite/Standard), Executive Dashboard, Loss & Shortage Intelligence, Fuel Theft Reports, Vehicle Faults (repeat-fault analysis), Fleet (with dispatch-eligibility check), Trips, Dispatch approval, Deliveries with reconciliation workflow, Risk register with 5x5 heatmap, Incidents, Corrective actions, Maintenance, Compliance, Drivers (masked fields), Depots (comparison), Operations map (simulated positions), Notifications/exception engine, Reports (print + CSV), Settings (tolerances, bands, reseed), Audit log, Users.
**Placeholder pages (clearly labelled):** HSSE, Asset management, Performance indicators, Data quality & submissions.
**Not yet done:** dark theme; vehicle/driver/incident profile tabs (generic detail dialog used); incident investigation workflow; persisted alert lifecycle; PDF via jsPDF (print-to-PDF used); React Hook Form and shadcn/ui (own components used, same patterns); TanStack Table/Query (Dexie live queries and own table used); Leaflet map (SVG schematic used; avoids tile dependency); Playwright tests in the project.
**Decisions changed from the plan:** Dexie live queries replace TanStack Query; schematic SVG map replaces Leaflet.

### Round 1: data safety, dispatch and identity (2027-01-01)
- Edits change only the fields edited; theft evidence, drivers and dates are kept. The audit log records old and new values.
- Approval checks status, papers, faults, maintenance, licence, product, capacity and double booking. Approval takes the vehicle; delivery or cancellation frees it.
- Trips run from approval to a recorded delivery. Suspected pilferage must be investigated, and unexplained shortages cannot be approved.
- Tolerance and risk bands apply to all records as soon as they are saved. Updates no longer wipe data.
- New logo, colours, typeface, fleet tanker graphic, grouped alerts.

### Round 2: numbers, exports and approvals (2027-01-01)
- One definition per figure in `src/domain/metrics.ts`, shared by the dashboard, reports, alerts and module pages. The definitions are shown in the app under "How these figures are worked out".
- Charts cover the whole selected period with no gaps (7-day blocks up to 90 days, Lagos calendar months beyond), so bars add up to the headline figures. A rate with nothing to measure shows a dash, not 0%.
- Shortages, normal variance and over-deliveries are separate. Prices are dated in Settings. Theft value leaves out reports not substantiated.
- Overdue service is worked out from the service date. Replaced documents no longer count as expired.
- Routes and drivers show counts, likely ranges and, for drivers, the number expected on the same destinations.
- CSV files open correctly in Excel, carry units, IDs and raw naira, use Lagos dates, and neutralise cells that look like formulas.
- Named accounts replace the role picker. `tripWorkflow.ts` reads the account from the database and refuses self-approval for every role, administrators included.

### Round 3: server and real sign-in (2027-01-01)
- A Node server with one SQLite file replaces the browser database. Everyone sees the same records, updated within 15 seconds.
- Email and password for each person (scrypt), a cookie that scripts cannot read, sign-out after 8 hours without use, and limits on guessing. Administrators create one-time password links that last 72 hours. The first administrator needs a code from the server log.
- The server checks role, form and two-person rules on every change, and removes phone numbers, licence numbers, emails and the audit log for roles that may not see them.
- Sections 2.1 to 2.5 describe the earlier browser-only design. Where they differ, this section is current.
- Not included: two-step sign-in, sending links by email, and roles limited to one depot. Roles without the matching page still receive the records behind the shared dashboard.
- Starting without the demo records is not possible yet, because depots, clients and prices have no import or first-time entry for a real company.

### Renamed to Litremark (2027-01-01)
- Tankora was dropped because of existing users of the name (Tankora Energy Shipping and Storage, and the FuelNook Tankora! fuel app; tankora.com is also registered).
- New mark: the same tanker barrel, with the gap now forming an L from the dipstick and the litre line. Logo files are `public/brand/litremark-*`.

### Round 4: live 3D map (2027-01-01)
- MapLibre GL with satellite, streets, 3D buildings and terrain, all from services that need no key. The security policy allows only those three sites.
- Vehicles follow real highways (39,668 km of OpenStreetMap roads, routed in the browser) by their schedule. GPS trackers are the next step for true positions.
- The server sends a signal when anything is saved (`/api/live`), so every open screen updates in a second or two. Checking every 15 seconds stays as a fallback.
- Theft reports and incidents can carry an exact spot, and depots must. Click the map or paste a point from Google Maps. Without one, the map says the place is approximate.
- Sharper satellite pictures need a paid provider with a key.

### Round 5: demo mode (2027-01-01)
- One repository, run twice. `DEMO=1` turns the demo on, with its own database, which starts fresh each night.
- Three roles without passwords, because nobody may approve their own work. Accounts, settings and passwords cannot be changed.
- The demo and the real app refuse each other's database at start-up.

### Round 6: browser demo (2027-01-01)
- The demo for the portfolio runs fully in the visitor's browser and is hosted as plain files on Vercel, so nobody waits for a server to wake.
- Only storage (`server/store.ts`) and sign-in are swapped, in `src/demo/`. Commands, checks and approvals are the server's own. The real build contains none of it.
- The map remembers what each person last saw, so coming back to it shows what changed since.

### Round 7: landing page (2027-01-01)
- The demo opens with a landing page in the style of a Nigerian highway sign: an animated map of the real road network, one example load followed by scrolling, a film of the live map, and the three roles on a junction sign.
- Zorbit Technology is credited, with a link, on the landing page, the sign-in page and at the foot of the menu. The name and address are in `src/config/brand.tokens.ts`.

### Round 8: plainer words (2027-01-02)
- The landing page, page descriptions, README and demo records were rewritten in plainer words. Depots, clients, workshops and risk plans now read like working records, and the demo is labelled as a demo in the bar at the top of each page.

**Next:** real data (an empty start and importing the company's own records), then hosting.

### Open decisions (need confirmation)
1. Brand: the owner chose the name Litremark. Owner sign-off on the logo and colours, plus hand searches of CAC and the Nigerian trademark register, are still to be done before anything is bought or printed.
2. Default seed preset: Standard (recommended) vs Full-scale.
3. Light-first theme, dark theme after brand is confirmed.
4. Risk severity bands and variance tolerance: keep the starting values, or wait for each company's policy?
5. Definitions of Asset Management and Performance Indicators (Section 4).
6. Which source systems a real customer would import from, to shape the import adapter.
