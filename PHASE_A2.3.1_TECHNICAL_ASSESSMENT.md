# Phase A2.3.1: Quantity-Based Project Controls and EVM Integration — Technical Assessment Report

**Prepared:** 2026-11-21
**Status:** Assessment complete — no implementation performed
**Scope:** Connect certified BOQ quantities to programme progress and Earned Value Management (EVM)

---

## 1. Existing Architecture and Reusable Components

### 1.1 Core EVM Engine (Preserved, Backward-Compatible)
**File:** `backend/src/services/evm.service.ts`

| Function | Signature | Purpose |
|----------|-----------|---------|
| `calculateEvm(input: EvmInputs)` | `plannedValue, earnedValue, actualCost, budgetAtCompletion → EvmResult` | Computes PV, EV, AC, SV, CV, SPI, CPI, EAC, ETC, VAC, TCPI |
| `aggregateEvm(inputs: EvmInputs[])` | Sums inputs then calls `calculateEvm` | Roll-up without double counting |
| `calculateEvmSafe(input: Partial<EvmInputs>)` | Returns `EvmSafeResult` with `complete: boolean` and `missing: string[]` | Never invents values; reports missing inputs explicitly |

**Forecast Assumptions (Explicit & Documented):**
- **Method:** CPI-based (`BAC / CPI` when `CPI > 0`; else `BAC` fallback)
- **ETC:** `EAC - AC`
- **VAC:** `BAC - EAC`
- **TCPI:** `(BAC - EV) / (BAC - AC)` when denominator ≠ 0; else `null`
- **Notes:** "Never causes invented costs"; "incomplete actual-cost data falls back to BAC with explicit flags"

### 1.2 EVM Integration Service
**File:** `backend/src/services/evm.integration.service.ts` — ~600 lines

**Inputs:**
- Approved programme baselines (`ProgrammeBaseline.snapshot` JSON with activities, dependencies, calendar, scheduled dates)
- Activity execution records (`ActivityExecution`) with `percentComplete`, `actualStartDate`, `actualFinishDate`
- Activity progress updates (`ActivityProgressUpdate`) with historical `reportedAt`, `percentComplete`, `isCorrection`
- Actual costs from `ProjectExpense` (status = `ACTIVE` only; `CORRECTED`/`VOID` excluded)
- BAC from approved/official `Boq.totalMinor` (fallback: baseline snapshot metadata)

**Calculations (Current):**
- **PV:** Linear interpolation across planned start/finish from baseline scheduled dates
  - `schedulePlannedValue(bac, plannedStart, plannedFinish, asOf)` → `bac * clamp((t - s) / (f - s))`
- **EV:** `earnedValue(bacLeaf, percentComplete)` → `bacLeaf * clamp(percentComplete / 100)`
- **AC:** Sum of `ProjectExpense.amountMinor` where `expenseDate ≤ asOf` and `status = ACTIVE`
- **SPI/CPI/EAC/ETC/VAC/TCPI:** Via `calculateEvm`

**Outputs (Privacy-Aware):**
- **Internal (CONTRACTOR/ADMIN/AUDITOR/PROCUREMENT_OFFICER):** Full PV, EV, AC, SPI, CPI, SV, CV, EAC, ETC, VAC, TCPI
- **Client-safe:** PV, EV, SV, SPI only; AC, CV, CPI, EAC, ETC, VAC, TCPI withheld
- **Time-phased series:** Daily PV/EV/AC for date range
- **Historical EV trend:** From recorded progress update dates (capped at 120 points)
- **WBS/Activity breakdown:** Leaf-only aggregation (prevents summary double counting)
- **Baseline selection:** Explicit `baselineId` query param; historical snapshots preserved

**API Routes:** `GET /api/v1/projects/:projectId/evm`, `GET /api/v1/projects/:projectId/evm/baselines`

### 1.3 Programme & Baseline Infrastructure
- **Programme:** `ProjectProgramme` (one per project) with `status`, `startDate`, `currentApprovedBaselineId`
- **Activities:** `ProgrammeActivity` (tree via `parentId`) with `durationDays`, `isMilestone`, `responsibleLabel`
- **Dependencies:** `ActivityDependency` (FS/SS/FF/SF with `offsetWorkingDays`)
- **Calendar:** `ProgrammeCalendar` with `workingDays`, `holidays`, `exceptions`
- **Baselines:** `ProgrammeBaseline` with immutable `snapshot` JSON (activities, dependencies, calendar, milestones, scheduledDates)
- **Revisions:** `ProgrammeRevision` workflow with base baseline, approval, and new approved baseline creation
- **Execution:** `ActivityExecution` (per `stableActivityId` per programme) with `percentComplete`, `status`
- **Progress Updates:** `ActivityProgressUpdate` (historical, time-ordered, `isCorrection` flag)

### 1.4 Quantity Measurement System (Phase A2.2 Complete)
**File:** `backend/src/services/quantityMeasurement.service.ts`

**Workflow:** `DRAFT` → `SUBMITTED` → `REVIEWED` → `CERTIFIED` (or `REJECTED`/`SUPERSEDED`)
- **Create/Edit Draft:** CONTRACTOR only (submitter only)
- **Submit:** CONTRACTOR (submitter only)
- **Review:** CONSULTANT_ENGINEER, CLIENT, ADMIN, AUDITOR
- **Certify:** CONSULTANT_ENGINEER, ADMIN (not submitter)
- **Supersede:** Submitter (CONTRACTOR) or Reviewer/Certifier with `correctionReason`

**Aggregation:**
```typescript
async certifiedTotal(actor, projectId, { stableActivityId?, boqItemId? }): Promise<Decimal>
  where status = "CERTIFIED"  // superseded/rejected excluded by default
```

**Data Model (`QuantityMeasurement`):**
- `projectId`, `programmeId`, `stableActivityId`, `boqItemId`, `boqActivityLinkId?`
- `measurementDate`, `measuredQuantity` (Decimal), `unit`, `location`, `notes`
- `evidenceId`, `projectDocumentId`
- Status chain with `submittedById/At`, `reviewedById/At`, `certifiedById/At`, `supersedesId` (self-referential)

### 1.5 BOQ-to-Activity Mapping
**File:** `backend/src/services/boqActivityMapping.service.ts`

**`BoqActivityLink` (ACTIVE/SUPERSEDED):**
- `plannedQuantity` (Decimal), `plannedRateMinor?`, `plannedAmountMinor?`
- Links `boqItemId` ↔ `activityId` with `programmeId`, `baselineId?`, `revisionId?`
- **Allocation Control:** Sum of ACTIVE `plannedQuantity` ≤ BOQ `quantity` + approved variations
- **Privacy:** `plannedRateMinor`/`plannedAmountMinor` only for CLIENT/ADMIN/CONSULTANT_ENGINEER

### 1.6 Cost & Expense Records
**`ProjectExpense` (ACTIVE/CORRECTED/VOID):**
- `amountMinor`, `expenseDate`, `category`, `supplierPayee`, `reference`
- Optional `boqItemId`, `boqSectionId`, `procurementRequestId`, `procurementPurchaseId`
- **Only ACTIVE expenses count toward AC** (CORRECTED/VOID excluded)
- No direct "commitment" table; procurement commitments tracked separately via `ProcurementRequest`/`ProcurementPurchase`

---

## 2. Existing EVM Capabilities and Gaps

| Capability | Status | Notes |
|------------|--------|-------|
| PV from baseline scheduled dates | ✅ Implemented | Linear interpolation across planned start/finish |
| EV from `percentComplete` (activity execution/progress) | ✅ Implemented | Uses latest progress update ≤ `asOf` |
| AC from ACTIVE `ProjectExpense` | ✅ Implemented | Filtered by `expenseDate ≤ asOf`; privacy-redacted |
| SPI, CPI, SV, CV | ✅ Implemented | Standard formulas |
| EAC, ETC, VAC, TCPI (CPI-based) | ✅ Implemented | Explicit fallback to BAC when CPI unavailable |
| Time-phased series (daily) | ✅ Implemented | `start`/`end` query params |
| Historical EV trend | ✅ Implemented | From progress update dates |
| Baseline comparison | ✅ Implemented | `baselineId` param selects immutable snapshot |
| WBS/Activity breakdown (leaf-only) | ✅ Implemented | No summary double counting |
| Role-based privacy (AC withheld from client) | ✅ Implemented | `isContractorInternal` check |
| Cost-loading to activities | ❌ **Gap** | No BoQ-item-to-activity cost map; leaf BAC = duration-weighted |
| Quantity-driven EV | ❌ **Gap** | Current EV uses `percentComplete` from execution, not certified quantity |
| Certified quantity aggregation by activity/BoQ | ✅ Service exists | `certifiedTotal(actor, projectId, { stableActivityId, boqItemId })` |
| Historical certified quantity (as-of date) | ❌ **Gap** | `certifiedTotal` has no date filter; cannot reconstruct historical certified qty |
| Variations impact on BAC/allocation | ✅ Partial | BOQ variations increase available quantity; approved variations included in `availableQuantityForBoqItem` |

---

## 3. Quantity-to-Programme Integration Design

### 3.1 Current Data Flow
```
BoQ Item (quantity, rateMinor, amountMinor)
    │
    ├── BoqActivityLink (plannedQuantity, plannedRateMinor, plannedAmountMinor)  ← allocation
    │       │
    │       └── programmeId + activityId  (links to ProgrammeActivity)
    │
    └── QuantityMeasurement (measuredQuantity, status=CERTIFIED)
            │
            └── stableActivityId + boqItemId  (same keys as BoqActivityLink)
```

### 3.2 Integration Points Required

| Link | Current State | Needed for A2.3 |
|------|---------------|-----------------|
| **Planned Quantity (Budget Qty)** | `BoqActivityLink.plannedQuantity` (ACTIVE only) | ✅ Available |
| **Certified Quantity (Earned Qty)** | `QuantityMeasurement` where `status=CERTIFIED` | ✅ Aggregatable via `certifiedTotal` |
| **Quantity Progress %** | ❌ Not computed | `certifiedQty / plannedQty` per BoQ item/activity |
| **Historical Certified Qty (as-of)** | ❌ No date filter on `certifiedTotal` | Add `asOf` filter to service |
| **Rate for EV (Budgeted Cost of Work Performed)** | `BoqItem.rateMinor` or `BoqActivityLink.plannedRateMinor` | ✅ Available on both |
| **Actual Cost per Activity/BoQ** | `ProjectExpense` with optional `boqItemId` | ⚠️ Sparse attribution; activity-level AC withheld |

### 3.3 Recommended Quantity-EVM Bridge

**New Service:** `quantityEvmIntegrationService` (or extend `evmIntegrationService`)

**Inputs per Leaf Activity:**
```typescript
type QuantityEvmInputs = {
  activityId: string;
  stableActivityId: string;
  boqItemId: string;
  // Planned (from BoqActivityLink ACTIVE)
  plannedQuantity: Decimal;
  plannedRateMinor: number | null;        // from BoqActivityLink or BoqItem fallback
  // Earned (from QuantityMeasurement CERTIFIED)
  certifiedQuantity: Decimal;             // as of reporting date
  certifiedRateMinor: number | null;      // same rate basis as planned
  // Actual Cost (from ProjectExpense)
  actualCostMinor: number | null;         // sum of ACTIVE expenses ≤ asOf, attributable to this boqItemId
};
```

**Calculations:**
| Metric | Formula | Data Source |
|--------|---------|-------------|
| **Quantity Progress %** | `certifiedQuantity / plannedQuantity` (clamped 0–1) | BoqActivityLink + QuantityMeasurement |
| **Planned Value (PV)** | `plannedQuantity * plannedRateMinor * scheduleFactor(asOf)` | BoqActivityLink + baseline schedule |
| **Earned Value (EV)** | `certifiedQuantity * plannedRateMinor` | QuantityMeasurement (CERTIFIED) + BoqActivityLink rate |
| **Actual Cost (AC)** | Sum of ACTIVE `ProjectExpense.amountMinor` where `boqItemId` matches & `expenseDate ≤ asOf` | ProjectExpense |
| **SV / CV / SPI / CPI** | Standard EVM formulas | Derived |

**Key Design Decisions:**
1. **Rate Basis:** Use `BoqActivityLink.plannedRateMinor` if set; else `BoqItem.rateMinor`. This ensures the same rate basis for PV and EV (avoids rate mismatch).
2. **Quantity vs. % Complete:** Certified quantity **replaces** `percentComplete` as EV driver for BoQ-mapped activities. Non-BoQ-mapped activities retain `percentComplete`-based EV.
3. **Historical Reconstruction:** Add `asOf` parameter to `certifiedTotal` (filter `certifiedAt ≤ asOf` or `measurementDate ≤ asOf`).
4. **Supersession Handling:** Only latest ACTIVE `BoqActivityLink` + latest CERTIFIED `QuantityMeasurement` per `(activityId, boqItemId)` chain.
5. **Double Counting Prevention:** Aggregate at leaf `(activityId, boqItemId)`; roll up via WBS tree from leaves only.

---

## 4. Exact Calculation Formulas and Data Sources

### 4.1 Per Leaf (Activity × BoQ Item) Cell

| Variable | Source | Notes |
|----------|--------|-------|
| `plannedQty` | `BoqActivityLink.plannedQuantity` (ACTIVE, latest supersession) | Decimal |
| `plannedRate` | `BoqActivityLink.plannedRateMinor` ?? `BoqItem.rateMinor` | Minor units |
| `certifiedQty` | `QuantityMeasurement` where `status=CERTIFIED` AND `certifiedAt ≤ asOf` (or `measurementDate ≤ asOf`), SUM per `(stableActivityId, boqItemId)` | Decimal; superseded/rejected excluded |
| `actualCost` | `ProjectExpense` where `status=ACTIVE` AND `boqItemId` matches AND `expenseDate ≤ asOf`, SUM `amountMinor` | Integer minor; may be 0 if unattributed |

**Derived:**
```
quantityProgress = clamp(certifiedQty / plannedQty, 0, 1)
pvCell = plannedQty * plannedRate * scheduleFactor(asOf)      // scheduleFactor from baseline dates
evCell = certifiedQty * plannedRate                            // same rate basis
acCell = actualCost                                            // may be null if not attributable
```

**Schedule Factor (PV Time-Phasing):**
```
scheduleFactor(asOf) = clamp((asOf - plannedStart) / (plannedFinish - plannedStart), 0, 1)
```
Uses `Baseline.snapshot.scheduledDates[activityId].start/finish` (or computed from scheduling engine).

### 4.2 Aggregation Rules

| Level | PV | EV | AC | BAC |
|-------|----|----|-----|-----|
| **Leaf (Activity × BoQ Item)** | `pvCell` | `evCell` | `acCell` | `plannedQty * plannedRate` |
| **Activity** | Σ leaf PV | Σ leaf EV | Σ leaf AC (if attributable) | Σ leaf BAC |
| **WBS (Summary)** | Σ descendant leaf PV | Σ descendant leaf EV | Σ descendant leaf AC | Σ descendant leaf BAC |
| **Project** | Σ all leaf PV | Σ all leaf EV | Σ all leaf AC | Σ all leaf BAC (or BoQ totalMinor) |

**No Double Counting:** Only leaf cells contribute. Summary activities have no direct BoQ links.

### 4.3 Project-Level EVM Metrics

```
PV = Σ leaf pvCell
EV = Σ leaf evCell
AC = Σ leaf acCell (only where attributable; otherwise project-level ACTIVE expenses)
BAC = BoQ.totalMinor (approved/official) or Σ leaf (plannedQty * plannedRate)

SV = EV - PV
CV = EV - AC
SPI = PV == 0 ? null : EV / PV
CPI = AC == 0 ? null : EV / AC
EAC = (CPI == null || CPI == 0) ? BAC : BAC / CPI
ETC = EAC - AC
VAC = BAC - EAC
TCPI = (BAC - AC) == 0 ? null : (BAC - EV) / (BAC - AC)
```

### 4.4 Variation & Baseline Revision Impact

| Change | Effect on Calculations |
|--------|------------------------|
| **BoQ Variation (APPROVED)** | Increases `availableQuantity` for `BoqActivityLink` allocation; may increase BAC if new official BoQ created |
| **Programme Revision (New Baseline)** | New `ProgrammeBaseline.snapshot` with revised `scheduledDates`; PV time-phasing changes; historical baselines preserved for comparison |
| **BoqActivityLink Supersession** | Old link status = SUPERSEDED (excluded from plannedQty); new ACTIVE link used |
| **QuantityMeasurement Supersession** | Old measurement status = SUPERSEDED (excluded from certifiedQty); new CERTIFIED measurement used |

---

## 5. Historical Reporting Approach

### 5.1 Current Capability
- **Baseline Snapshots:** Immutable JSON in `ProgrammeBaseline.snapshot`; selectable via `baselineId`
- **Progress Updates:** `ActivityProgressUpdate.reportedAt` timestamps; `latestPercentAtOrBefore(asOf)` already implemented
- **Expenses:** `ProjectExpense.expenseDate` filterable

### 5.2 Gap: Certified Quantity History
**Current:** `certifiedTotal(actor, projectId, { stableActivityId, boqItemId })` — no date filter
**Required:** Add `asOf` parameter to filter by `certifiedAt` (or `measurementDate`):
```typescript
async certifiedTotal(actor, projectId, { stableActivityId?, boqItemId?, asOf?: Date }): Promise<Decimal>
  where status = "CERTIFIED" AND (certifiedAt ≤ asOf OR measurementDate ≤ asOf)
```

### 5.3 Recommended Historical API
```
GET /projects/:projectId/evm?asOf=2026-06-30&baselineId=bl-123
```
Returns PV/EV/AC/SPI/CPI **as they would have been reported on that date** using:
- Baseline snapshot `bl-123` scheduled dates
- Progress updates ≤ `asOf`
- Certified quantities with `certifiedAt ≤ asOf`
- Expenses with `expenseDate ≤ asOf`

---

## 6. Authorization and Privacy Requirements

### 6.1 Role Matrix for Quantity-EVM Data

| Data Element | CONTRACTOR (internal) | ADMIN | CONSULTANT_ENGINEER | CLIENT | AUDITOR |
|--------------|----------------------|-------|---------------------|--------|---------|
| PV, EV, SV, SPI | ✅ | ✅ | ✅ | ✅ | ✅ |
| AC, CV, CPI | ✅ | ✅ | ✅ | ❌ (withheld) | ✅ |
| EAC, ETC, VAC, TCPI | ✅ | ✅ | ✅ | ❌ (withheld) | ✅ |
| BoQ rates (`rateMinor`, `plannedRateMinor`) | ✅ | ✅ | ✅ | ❌ | ✅ |
| `ProjectExpense.supplierPayee`, `reference` | ✅ | ✅ | ⚠️ | ❌ | ✅ |
| Certified quantity per activity | ✅ | ✅ | ✅ | ✅ | ✅ |
| Planned quantity per activity | ✅ | ✅ | ✅ | ✅ | ✅ |

**Rule:** `isContractorInternal(actor, project)` = `actor.role === CONTRACTOR && actor.contractorId === project.contractorId` OR `actor.role in [ADMIN, AUDITOR, PROCUREMENT_OFFICER]`

### 6.2 Commercial Data Protection
- Never expose `supplierPayee`, `reference`, `costRateMinor`, `hourlyRateMinor` to non-internal roles
- Redact AC-dependent metrics (CV, CPI, EAC, ETC, VAC, TCPI) when AC withheld
- Audit log all EVM data access (already via `auditService`)

### 6.3 Integrity Constraints
- **No Baseline Mutation:** `ProgrammeBaseline.snapshot` is write-once; revisions create new baselines
- **No Invented Values:** `calculateEvmSafe` returns `complete: false` with `missing[]` rather than fabricating
- **Supersession Chain:** Both `BoqActivityLink` and `QuantityMeasurement` preserve superseded records with `status=SUPERSEDED`
- **Allocation Lock:** `BoqActivityLink` creation uses `SELECT FOR UPDATE` on `BoqItem` to serialize concurrent allocations

---

## 7. Recommended API and Frontend Changes

### 7.1 Backend API Extensions

#### 7.1.1 Quantity Measurement Service
**File:** `backend/src/services/quantityMeasurement.service.ts`

```typescript
// ADD asOf parameter to certifiedTotal
async certifiedTotal(actor: PublicUser, projectId: string, filters: {
  stableActivityId?: string;
  boqItemId?: string;
  asOf?: Date | string;  // NEW: filter certifiedAt ≤ asOf
} = {}): Promise<Prisma.Decimal>
```

#### 7.1.2 New EVM Integration Endpoint (or extend existing)
**File:** `backend/src/services/evm.integration.service.ts` → new method `getProjectQuantityEvm`

**Query Params:** `asOf`, `start`, `end`, `baselineId`, `scope` (project|wbs|activity), `includeQuantity=true`

**Response Additions:**
```typescript
{
  // ... existing fields
  quantity: {
    project: {
      plannedQty: Decimal,
      certifiedQty: Decimal,
      quantityProgress: number,  // 0-1
    },
    activities: [{
      activityId,
      stableActivityId,
      boqItemId,
      plannedQty,
      certifiedQty,
      quantityProgress,
      plannedRateMinor,
      pvMinor,
      evMinor,
      acMinor,
    }],
    // ... WBS aggregation
  }
}
```

#### 7.1.3 Baseline-Aware Allocation
Ensure `BoqActivityLink` queries respect `baselineId`/`revisionId` when listing planned quantities for EVM.

### 7.2 Frontend Changes

#### 7.2.1 EVM Dashboard (`EvmDashboardPage.tsx`)
- Add **"Quantity Progress"** metric cards (Planned Qty, Certified Qty, Qty %)
- Add toggle: "EV Basis: % Complete / Certified Quantity"
- Show quantity variance: `Certified Qty - Planned Qty (time-phased)`
- Display BoQ item rate basis used for EV

#### 7.2.2 Measurement Entry Page (`MeasurementEntryPage.tsx`)
- Show **Quantity Progress** badge per BoQ mapping: `certifiedQty / plannedQty`
- Link to EVM dashboard with pre-filled `asOf` = `measurementDate`

#### 7.2.3 New API Client
**File:** `frontend/src/features/evm/api/evmApi.ts` → add `getProjectQuantityEvm`

---

## 8. Database Changes (If Genuinely Necessary)

| Change | Necessary? | Rationale |
|--------|------------|-----------|
| Add `asOf` filter to `certifiedTotal` query | ✅ **Yes** (code only) | No schema change; add `where.certifiedAt.lte` in service |
| Add `certifiedAt` index on `QuantityMeasurement` | ✅ **Yes** (migration) | `certifiedAt` currently nullable; add `@@index([certifiedAt])` for historical queries |
| Add `boqItemId` to `ActivityExecution`/`ActivityProgressUpdate` | ❌ No | Link via `stableActivityId` + `BoqActivityLink` join |
| New `QuantityEvmSnapshot` table | ❌ No | Compute on-demand from immutable sources; no materialization needed |
| `ProjectExpense` commitment vs. actual distinction | ⚠️ Future | Current AC = ACTIVE expenses only; commitments tracked separately |

**Recommended Migration (Minimal):**
```sql
-- Add index for historical certified quantity queries
CREATE INDEX "QuantityMeasurement_certifiedAt_idx" ON "QuantityMeasurement" ("certifiedAt");
```

---

## 9. Test Strategy and Acceptance Criteria

### 9.1 Unit Tests (Backend)
| Test | Description |
|------|-------------|
| `certifiedTotal` with `asOf` | Returns sum of CERTIFIED measurements where `certifiedAt ≤ asOf` |
| `certifiedTotal` excludes SUPERSEDED/REJECTED | Verified by default filter |
| Quantity progress calculation | `certifiedQty / plannedQty` clamped 0–1 |
| EV = certifiedQty × plannedRate (same rate basis) | Not BoQItem.rateMinor if BoqActivityLink.plannedRateMinor set |
| PV time-phasing with baseline schedule | Uses `scheduledDates` from selected baseline |
| Historical baseline comparison | Different `baselineId` → different PV for same `asOf` |
| AC attribution by BoQ item | Only expenses with matching `boqItemId` |
| Privacy redaction for CLIENT role | AC, CV, CPI, EAC, etc. null in response |

### 9.2 Integration Tests (Backend)
| Test | Description |
|------|-------------|
| Full quantity-EVM pipeline | Create BoQ → BoqActivityLink → certified QuantityMeasurement → EVM query |
| Supersession chain | Supersede link + measurement → only latest ACTIVE/CERTIFIED used |
| Variation impact | Approved BoQ variation increases available quantity for allocation |
| Programme revision | New baseline changes PV time-phasing; old baseline preserved |

### 9.3 Frontend Tests
| Test | Description |
|------|-------------|
| EVM dashboard shows quantity metrics | PV/EV/AC + Planned/Certified Qty + Qty Progress |
| Baseline selector changes PV/time-phase | Different baseline → different PV series |
| As-of date changes EV (certified qty) | Historical `asOf` uses certifiedAt filter |
| Client view hides AC-dependent metrics | CPI/CV/EAC withheld; SPI/SV visible |

### 9.4 Acceptance Criteria (A2.3.2–A2.3.5)

| Phase | Criteria |
|-------|----------|
| **A2.3.2** Quantity-EVM Bridge | `GET /evm?includeQuantity=true` returns `quantity` object with project/activity breakdown; EV = certifiedQty × plannedRate; PV time-phased from baseline |
| **A2.3.3** Historical Reporting | `asOf` parameter on certifiedTotal works; EVM dashboard shows correct historical PV/EV for past dates |
| **A2.3.4** Privacy & Authorization | Client role never sees AC, rates, supplierPayee; auditor/admin sees all; contractor sees own project only |
| **A2.3.5** Dashboard & UX | Quantity progress % visible on measurement page; EVM dashboard toggle between % complete and certified quantity EV basis; disclaimer that EV ≠ contractual completion |

---

## 10. Ordered Implementation Plan

### Phase A2.3.2: Quantity-EVM Bridge (Core Calculation)
1. **Backend:** Extend `quantityMeasurementService.certifiedTotal` with `asOf` filter
2. **Backend:** Add `getProjectQuantityEvm` method in `evm.integration.service.ts`
   - Join `BoqActivityLink` (ACTIVE) + `QuantityMeasurement` (CERTIFIED, `certifiedAt ≤ asOf`) + `ProjectExpense` (ACTIVE, `expenseDate ≤ asOf`, `boqItemId`)
   - Compute per-leaf `pvCell`, `evCell`, `acCell` using formulas in Section 4
   - Aggregate to activity/WBS/project using leaf-only rollup
3. **Backend:** Add route `GET /projects/:projectId/evm/quantity` (or extend existing with `includeQuantity=true`)
4. **Tests:** Unit tests for new calculations; integration test with full data setup

### Phase A2.3.3: Historical Reporting
1. **Backend:** Ensure `asOf` flows through to all sub-queries (certified qty, expenses, progress updates)
2. **Backend:** Add `certifiedAt` index on `QuantityMeasurement` (migration)
3. **Frontend:** EVM dashboard `asOf` date picker drives historical view
4. **Tests:** Historical baseline comparison; as-of date changes EV trend

### Phase A2.3.4: Privacy & Authorization Hardening
1. **Backend:** Audit `evm.integration.service.ts` redaction logic for new quantity fields
2. **Backend:** Ensure `plannedRateMinor`/`plannedAmountMinor` redacted for non-commercial roles
3. **Tests:** Role matrix verification (contractor, client, admin, engineer, auditor)

### Phase A2.3.5: Dashboard & UX
1. **Frontend:** Add quantity metrics to `EvmDashboardPage.tsx` (cards, tables)
2. **Frontend:** Add "EV Basis" toggle (% Complete / Certified Quantity)
3. **Frontend:** Show quantity progress on `MeasurementEntryPage.tsx` per BoQ mapping
4. **Frontend:** Link measurement entry → EVM dashboard with context
5. **Tests:** E2E flow from measurement creation to EVM visibility

---

## Appendix: Key File References

| Area | Files |
|------|-------|
| EVM Core | `backend/src/services/evm.service.ts`, `backend/src/services/evm.integration.service.ts` |
| EVM API | `backend/src/controllers/evm.controller.ts`, `backend/src/routes/evm.routes.ts` |
| EVM Frontend | `frontend/src/features/evm/api/evmApi.ts`, `frontend/src/features/evm/pages/EvmDashboardPage.tsx` |
| Programme/Baseline | `backend/src/services/programme/programme.baseline.service.ts`, `backend/src/services/programme/programme.planning.service.ts` |
| Quantity Measurement | `backend/src/services/quantityMeasurement.service.ts`, `backend/src/controllers/quantityMeasurement.controller.ts` |
| BOQ Mapping | `backend/src/services/boqActivityMapping.service.ts` |
| Cost/Expense | `backend/src/services/evm.integration.service.ts` → `loadReliableActualCosts` |
| Schema | `backend/prisma/schema.prisma` (models: `Boq`, `BoqItem`, `BoqActivityLink`, `QuantityMeasurement`, `ProgrammeBaseline`, `ActivityExecution`, `ActivityProgressUpdate`, `ProjectExpense`) |
| Tests | `backend/test/evm.test.ts`, `backend/test/evm.phase5.test.ts`, `backend/test/quantityMeasurement.test.ts`, `backend/test/boqActivityMapping.test.ts` |

---

**End of Assessment** — No code modifications made. Ready for Phase A2.3.2 implementation planning.