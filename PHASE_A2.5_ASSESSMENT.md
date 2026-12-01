# MjengoSmart — Phase A2.5: Integrated Cost Forecasting and Commercial Exposure

## Assessment Report

**Status:** Assessment Only — No Implementation  
**Date:** 2026-11-24  
**Prepared by:** Kilo (Software Engineer)

---

## 1. Existing Capability Inventory

### 1.1 Project Expenses & Expense Corrections
| Capability | Status | Details |
|---|---|---|
| **ProjectExpense model** | ✅ Implemented | `backend/prisma/migrations/20261105081629_add_project_expenses/migration.sql` — Fields: `projectId`, `createdById`, `boqId`, `boqItemId`, `boqSectionId`, `procurementRequestId`, `procurementPurchaseId`, `expenseDate`, `description`, `amountMinor`, `currency`, `category`, `supplierPayee`, `reference`, `evidenceId`, `projectDocumentId`, `status` (ACTIVE/CORRECTED/VOID), `correctionOfId`, `correctionReason` |
| **Expense CRUD** | ✅ Implemented | `financeService.listExpenses`, `createExpense`, `correctExpense` in `backend/src/services/finance.service.ts` |
| **Expense corrections** | ✅ Implemented | Corrections create new ACTIVE expense, mark original as CORRECTED, preserve audit trail with `correctionOfId` and `correctionReason` |
| **Expense categories** | ✅ Implemented | Free-text `category` field (e.g., MATERIALS, LABOUR, OVERHEAD) |
| **BOQ linkage** | ✅ Implemented | Optional `boqItemId`, `boqSectionId`, `boqId` |
| **Procurement linkage** | ✅ Implemented | Optional `procurementRequestId`, `procurementPurchaseId` |

### 1.2 Procurement Commitments & Purchase Orders
| Capability | Status | Details |
|---|---|---|
| **ProcurementRequest lifecycle** | ✅ Implemented | Status enum: `DRAFT` → `QUOTED` → `ORDERED` → `DELIVERED` / `CANCELLED` |
| **Quotations** | ✅ Implemented | `ProcurementQuotation` with `quotedAmountMinor`, `currency`, `validUntil`, `isSelected` |
| **Purchases (commitments)** | ✅ Implemented | `ProcurementPurchase` with `amountMinor`, `currency`, `purchasedAt` — linked to `ProcurementRequest` |
| **Deliveries** | ✅ Implemented | `ProcurementDelivery` with `deliveredAt`, `status` |
| **Financial mapping logic** | ✅ Implemented | In `financeService.getProjectFinanceOverview`: <br>• **Committed** = purchases from ORDERED/DELIVERED requests only<br>• **Proposed/Quoted** = DRAFT/QUOTED requests (not reserved)<br>• **Excluded** = CANCELLED requests<br>• **Overlap handling** = per purchase: `represented = min(sum(ACTIVE expenses linked), purchase.amountMinor)`; `outstanding = max(0, purchase.amountMinor - represented)` |

### 1.3 BOQ Values & Approved Variations
| Capability | Status | Details |
|---|---|---|
| **BOQ model** | ✅ Implemented | `Boq` with `status` (DRAFT/PENDING_APPROVAL/APPROVED/REJECTED/SUPERSEDED), `isOfficial`, `version`, `totalMinor`, breakdown fields (`subtotalMinor`, `preliminariesMinor`, `provisionalSumsMinor`, `primeCostMinor`, `contingencyMinor`, `adjustmentsMinor`, `vatMinor`) |
| **BOQ Items** | ✅ Implemented | `BoqItem` with `quantity`, `rateMinor`, `amountMinor`, `itemType` (MEASURED/PRELIMINARY/PROVISIONAL_SUM/PRIME_COST/CONTINGENCY/ADJUSTMENT) |
| **BOQ Sections** | ✅ Implemented | Hierarchical grouping with `subtotalMinor` |
| **BOQ Adjustments** | ✅ Implemented | `BoqAdjustment` with type (TAX/DISCOUNT/ADDITION/OTHER), percentage or fixed amount |
| **BOQ Approvals** | ✅ Implemented | `BoqApproval` per role (CLIENT, CONTRACTOR) with status PENDING/APPROVED/REJECTED |
| **BOQ Variations** | ✅ Implemented | `BoqVariation` with `snapshotBefore`, `snapshotAfter`, `totalDeltaMinor`, status (OPEN/UNDER_REVIEW/APPROVED/REJECTED) |
| **Contract Admin Variations** | ✅ Implemented | `ContractVariation` with `originalState`, `proposedState`, linked to `BlockchainEvent` |

### 1.4 BOQ-to-Programme Allocations
| Capability | Status | Details |
|---|---|---|
| **BoqActivityLink** | ✅ Implemented | Links `boqItemId` ↔ `activityId` with `plannedQuantity`, `plannedRateMinor`, `plannedAmountMinor`, `status` (ACTIVE/SUPERSEDED), `baselineId`, `revisionId` |
| **Allocation validation** | ✅ Implemented | `availableQuantityForBoqItem` enforces allocation ≤ BOQ quantity + approved variations |
| **Supersession** | ✅ Implemented | `supersedeLink` preserves history, creates replacement |
| **Commercial privacy** | ✅ Implemented | `hasCommercialAccess` — only CLIENT, ADMIN, CONSULTANT_ENGINEER see `plannedRateMinor`, `plannedAmountMinor` |

### 1.5 Certified Quantities & Earned Value
| Capability | Status | Details |
|---|---|---|
| **QuantityMeasurement** | ✅ Implemented | Status workflow: DRAFT → SUBMITTED → REVIEWED → CERTIFIED → SUPERSEDED/REJECTED |
| **Supersession handling** | ✅ Implemented | Historical `asOf` queries exclude superseded measurements |
| **Certified totals** | ✅ Implemented | `certifiedTotal`, `certifiedQuantitiesByActivityAndBoqItem` with `asOf` parameter |
| **EVM core formulas** | ✅ Implemented | `evm.service.ts`: `calculateEvm` (CPI-based EAC, ETC, VAC, TCPI), `calculateEvmSafe` (null-safe) |
| **EVM Integration** | ✅ Implemented | `evmIntegrationService.getProjectEvm`: PV from schedule, EV from % complete or certified qty, AC from ACTIVE expenses, BAC from approved BOQ total |
| **Quantity EVM** | ✅ Implemented | `evmIntegrationService.getProjectQuantityEvm`: EV = certifiedQty × plannedRate, PV = schedule-based, BAC from BoQ-Activity-Link rates |

### 1.6 Phase A2.4 Project-Control Services & Dashboard
| Capability | Status | Details |
|---|---|---|
| **Project Summary** | ✅ Implemented | `/project-control/summary` — aggregated quantities, EV, AC, SV, CV, SPI, CPI, exceptions, privacy redaction |
| **BOQ Item Drilldown** | ✅ Implemented | `/project-control/boq-items/:boqItemId` — allocations, measurements, expenses, exceptions, quantity progress |
| **Activity Drilldown** | ✅ Implemented | `/project-control/activities/:activityId` — WBS context, multiple BOQ items, financials, quantity progress |
| **Full Reconciliation** | ✅ Implemented | `/project-control/full-reconciliation` — detailed BOQ item & activity states with exceptions |
| **Privacy/Redaction** | ✅ Implemented | Role-based: CONTRACTOR/ADMIN/AUDITOR/CONSULTANT_ENGINEER = internal (see costs); CLIENT = redacted (costs null, messages "[REDACTED]") |
| **Historical baselines** | ✅ Implemented | `baselineId`, `revisionId`, `asOf` query params preserve snapshot accuracy |

### 1.7 Financial Permissions & Audit Records
| Capability | Status | Details |
|---|---|---|
| **Access control** | ✅ Implemented | `access.service.ts`: `assertCanReadProject`, `assertCanManageProject`, `assertCanWriteProject` — matrix: ADMIN/AUDITOR/PROCUREMENT_OFFICER = all; CONTRACTOR = own projects; CLIENT = own projects |
| **Commercial sensitivity** | ✅ Implemented | `hasCommercialAccess` in BOQ activity mapping; `isContractorInternal` in EVM integration; `privacy.internal` flag in project control |
| **Audit logging** | ✅ Implemented | `AuditLog` model + `auditService.record` — captures userId, action, entityType, entityId, metadata |
| **Blockchain anchoring** | ✅ Implemented | `BlockchainEvent` for key lifecycle events (verification, correction, variation, dispute) |

---

## 2. Identified Forecasting Gaps

### 2.1 What the Platform Can Reliably Calculate Today
| Metric | Available? | Source |
|---|---|---|
| **Actual cost to date (AC)** | ✅ Yes | `ProjectExpense` with status=ACTIVE, filtered by `expenseDate ≤ asOf` |
| **Outstanding planned quantities** | ✅ Yes | `BoqActivityLink.plannedQuantity` - certified quantity (from `QuantityMeasurement` CERTIFIED) |
| **Outstanding procurement commitments** | ✅ Yes | `financeService`: sum of `purchase.amountMinor - represented` for ORDERED/DELIVERED requests |
| **Unattributed project expenditure** | ✅ Yes | `financeService` / `projectControlService`: expenses without `boqItemId` |
| **Budget variance (actual vs approved BOQ)** | ✅ Yes | `financeService`: `actualExpensesMinor - approvedBudgetMinor` |
| **Schedule variance (EV vs PV)** | ✅ Yes | `projectControlService` / `evmIntegrationService`: `earnedValueMinor - plannedBudgetMinor` |
| **Cost variance (EV vs AC)** | ✅ Yes | `projectControlService`: `earnedValueMinor - actualCostMinor` |

### 2.2 What Is Missing / Cannot Be Reliably Calculated
| Gap | Impact | Root Cause |
|---|---|---|
| **Forecast cost to complete (ETC)** | ❌ Not available | No forward-looking estimation model; EVM `calculateEvm` only produces EAC/ETC when AC > 0 and CPI valid, but AC is not attributable to remaining work |
| **Forecast final cost (EAC)** | ⚠️ Partial | CPI-based EAC exists in `evm.service.ts` but requires reliable AC; activity-level AC attribution is approximate (proportional distribution) |
| **Forecast variance (EAC vs Budget)** | ❌ Not available | No persistent forecast snapshots; no variance tracking over time |
| **Cost overruns at BOQ-item level** | ⚠️ Partial | `financeService.boqBreakdown` shows actual vs BOQ amount, but no forecast of final cost per item |
| **Cost overruns at activity level** | ⚠️ Partial | `projectControlService` shows actual vs planned per activity, but no ETC/EAC per activity |
| **Remaining quantity × estimated unit cost** | ❌ Not available | No "estimated unit cost" field distinct from approved BOQ rate; no QS forecast adjustments |
| **Manual QS/PM forecast adjustments** | ❌ Not available | No model for human-entered forecasts with audit history |
| **Historical forecast comparison** | ❌ Not available | No forecast snapshot storage; forecasts would be overwritten |
| **Commitment double-counting prevention** | ⚠️ Partial | `financeService` handles purchase/expense overlap per purchase, but no unified commitment register across all commitment types |

### 2.3 Missing Data & Historical Limitations
1. **No estimated unit cost field** — Only approved BOQ `rateMinor` exists; no "current market rate" or "QS forecast rate"
2. **No forecast snapshot model** — Forecasts would overwrite; no temporal preservation
3. **Activity-level AC attribution is synthetic** — Distributed proportionally by certified quantity; not from actual cost loading
4. **No cost-loading schema** — `BoqActivityLink` has `plannedRateMinor` but no actual cost loading map
5. **Procurement commitments not unified with expense commitments** — Separate models, no single "outstanding commitments" view
6. **No baseline for commercial exposure** — No separation of committed vs. forecast vs. actual in a single model

---

## 3. Proposed Forecasting Calculation Model

### 3.1 Core Definitions (No Double-Counting)

```
┌─────────────────────────────────────────────────────────────────┐
│                    APPROVED BUDGET (BAC)                        │
│  = Official BOQ totalMinor (incl. approved variations)          │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                  ALLOCATED BUDGET                               │
│  = Σ BoqActivityLink.plannedAmountMinor (ACTIVE links)          │
│  ≤ Approved Budget (validated at link creation)                 │
└─────────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
┌─────────────────────┐ ┌─────────────────┐ ┌─────────────────────┐
│  ACTUAL EXPENDITURE │ │ OUTSTANDING     │ │  FORECAST COST TO   │
│  (AC to date)       │ │ COMMITMENTS     │ │  COMPLETE (ETC)     │
│                     │ │                 │ │                     │
│  Σ ACTIVE expenses  │ │ Σ (Purchase amt │ │  Per BOQ item /     │
│  (status=ACTIVE,    │ │  - expenses     │ │  activity:          │
│   expenseDate ≤     │ │  linked to      │ │  - Remaining qty ×  │
│   asOf)             │ │  purchase)      │ │    estimated unit   │
│                     │ │ + Uninvoiced    │ │    cost             │
│  Unattributed =     │ │   deliveries    │ │  - Manual QS        │
│  expenses w/o       │ │ + Pending       │ │    adjustments      │
│  boqItemId          │ │   change orders │ │                     │
└─────────────────────┘ └─────────────────┘ └─────────────────────┘
              │               │               │
              └───────────────┼───────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│               FORECAST FINAL COST (EAC = FFC)                   │
│  = Actual Expenditure + Outstanding Commitments + Forecast ETC  │
│  = AC + OC + ETC                                                │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     FORECAST VARIANCE (FV)                      │
│  = Forecast Final Cost - Approved Budget                        │
│  = FFC - BAC                                                    │
│  (Positive = overrun, Negative = underrun)                      │
└─────────────────────────────────────────────────────────────────┘
```

### 3.2 Key Principles

| Principle | Enforcement |
|---|---|
| **No double-counting** | Outstanding Commitments = Purchase amount - min(linked ACTIVE expenses, purchase amount). Expenses linked to purchases reduce outstanding commitment, not add to it. |
| **Historical actuals vs future estimates** | AC = only recorded expenses (expenseDate ≤ asOf). ETC = forward-looking only (remaining qty × estimated rate). Never use current rates to reconstruct historical AC. |
| **Commitment hierarchy** | 1. Invoiced & paid (in AC) → 2. Invoiced not paid (in OC) → 3. Purchase ordered not invoiced (in OC) → 4. Pending change orders (in OC) → 5. Forecast ETC (not a commitment) |
| **BOQ-item granularity** | All calculations decomposable to BOQ item level via `boqItemId` on expenses, purchases, allocations, measurements |
| **Activity granularity** | All calculations decomposable to activity level via `BoqActivityLink` (activityId ↔ boqItemId) |

---

## 4. Forecasting Methodology Comparison

| Approach | Formula | When Appropriate | Data Required | Pros | Cons |
|---|---|---|---|---|---|
| **1. Remaining Qty × Estimated Unit Cost** | `ETC = Σ (remainingPlannedQty × estimatedUnitCost)` | Detailed bottom-up forecasting; QS has current market rates; BOQ-item level accuracy needed | • Remaining planned qty (from allocations - certified)<br>• Estimated unit cost (new field: QS forecast rate)<br>• BOQ-item mapping | • Most accurate for measurable work<br>• Transparent, auditable<br>• Aligns with quantity surveying practice | • Requires maintaining estimated rates<br>• Not suitable for lump-sum/provisional items |
| **2. CPI-based EAC** | `EAC = BAC / CPI` (when CPI > 0)<br>`ETC = EAC - AC` | Sufficient actual cost history; performance trend stable; project-level forecasting | • BAC (approved budget)<br>• AC (actual cost to date)<br>• EV (earned value) | • Simple, standard EVM<br>• Captures cost performance trend<br>• Works with incomplete allocation mapping | • Requires reliable AC & EV<br>• Assumes past performance predicts future<br>• Masks item-level variances |
| **3. Budget-based ETC** | `ETC = BAC - EV` | Original budget still valid; no significant scope change; early project phase | • BAC<br>• EV | • Conservative (assumes plan holds)<br>• Simple | • Ignores actual cost performance<br>• Unreliable once variances emerge |
| **4. Activity-level Cost Forecasting** | `ETC_activity = Σ (remainingQty × forecastRate)` per activity, roll up to WBS | Programme-driven cost control; need cashflow by time period | • Activity allocations with remaining qty<br>• Forecast rates per activity/BOQ item<br>• Schedule dates for phasing | • Aligns with programme<br>• Enables time-phased cashflow<br>• Detects overruns early at WBS level | • Requires detailed mapping<br>• More data maintenance |
| **5. Manual QS/PM Forecast Adjustments** | `ETC = Σ (remainingQty × BOQrate) + Σ manualAdjustments`<br>Each adjustment: `{boqItemId, adjustmentMinor, reason, authorId, timestamp}` | Exception-driven changes; market shifts; known risks; provisional sums | • Base forecast (any above method)<br>• Adjustment log with audit trail<br>• Authorization (QS/PM only) | • Captures expert judgment<br>• Full audit history<br>• Handles non-quantity items (provisional sums, contingencies) | • Subjective<br>• Requires governance<br>• Can mask underlying issues if overused |

### 4.1 Recommended Hybrid Approach

**Primary:** Remaining Quantity × Estimated Unit Cost (Method 1) at BOQ-item level  
**Fallback:** CPI-based EAC (Method 2) at project level when item-level data incomplete  
**Supplement:** Manual Adjustments (Method 5) with full audit trail for exceptions  

**Implementation Priority:**
1. Add `estimatedRateMinor` to `BoqActivityLink` (or new `BoqItemForecast` model)
2. Implement `ETC = Σ remainingQty × estimatedRateMinor` per BOQ item
3. Add `ForecastSnapshot` model for historical preservation
4. Add `ForecastAdjustment` model for manual QS/PM overrides
5. Build unified commitment register (expenses + purchases + pending changes)

---

## 5. Data & Historical Integrity Requirements

### 5.1 Forecast Snapshots (Append-Only)
```prisma
model ForecastSnapshot {
  id              String   @id @default(uuid())
  projectId       String
  baselineId      String?  // links to programme baseline used
  asOf            DateTime // forecast date (reporting date)
  method          ForecastMethod // enum: QUANTITY_BASED, CPI_BASED, MANUAL, HYBRID
  submittedById   String
  status          ForecastStatus @default(SUBMITTED) // SUBMITTED, APPROVED, SUPERSEDED
  
  // Project-level totals
  approvedBudgetMinor      Int
  actualCostMinor          Int
  outstandingCommitmentsMinor Int
  forecastETCMinor         Int
  forecastFinalCostMinor   Int
  forecastVarianceMinor    Int
  
  // Item-level breakdown (JSON for flexibility)
  itemBreakdown      Json   // [{boqItemId, remainingQty, estimatedRate, etcMinor, ...}]
  adjustmentLog      Json   // [{boqItemId, adjustmentMinor, reason, authorId, timestamp}]
  
  // Audit
  createdAt          DateTime @default(now())
  supersededById     String?  @unique
  supersedesId       String?
  
  @@index([projectId, asOf])
  @@index([baselineId])
}
```

### 5.2 Forecast Adjustments (Audit Trail)
```prisma
model ForecastAdjustment {
  id              String   @id @default(uuid())
  snapshotId      String
  boqItemId       String?
  activityId      String?
  adjustmentMinor Int      // positive = increase, negative = decrease
  reason          String
  authorId        String
  authorRole      Role
  createdAt       DateTime @default(now())
  
  @@index([snapshotId])
  @@index([boqItemId])
}
```

### 5.3 Integrity Rules
| Rule | Enforcement |
|---|---|
| **Snapshots never overwritten** | New forecast = new `ForecastSnapshot`; previous marked `SUPERSEDED` via `supersededById` |
| **Historical rates preserved** | `estimatedRateMinor` stored in snapshot `itemBreakdown`; never derived from current BOQ rates |
| **Baseline linkage** | Each snapshot references `baselineId` for quantity/planned context |
| **Adjustments immutable** | `ForecastAdjustment` insert-only; no updates/deletes |
| **Authorization** | Only CONTRACTOR (QS/PM), ADMIN, AUDITOR can create snapshots/adjustments |

---

## 6. Authorization & Privacy Model

### 6.1 Role Matrix for Forecasting Data

| Data Element | CONTRACTOR (QS/PM) | CONTRACTOR (Other) | CLIENT | CONSULTANT_ENGINEER | AUDITOR | ADMIN | PROCUREMENT_OFFICER |
|---|---|---|---|---|---|---|---|
| **Approved Budget (BAC)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Allocated Budget** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Actual Cost (AC)** | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ |
| **Outstanding Commitments** | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ✅* |
| **Forecast ETC / FFC** | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ |
| **Forecast Variance** | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ |
| **BOQ-item Forecast Detail** | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ |
| **Activity Forecast Detail** | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ |
| **Manual Adjustments** | ✅ (create) | ❌ | ❌ | ✅ (view) | ✅ (view) | ✅ (view) | ❌ |
| **Forecast Snapshots** | ✅ (create/view) | ❌ | ❌ | ✅ (view) | ✅ (view) | ✅ (view) | ❌ |
| **Supplier/Payee Details** | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |
| **Procurement Commercials** | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |

*PROCUREMENT_OFFICER sees commitments but not internal cost forecasts

### 6.2 Privacy Boundaries
- **Contractor-private**: Actual costs, supplier payees, internal rates, manual forecast adjustments
- **Client-safe**: Approved budget, allocated budget, quantities, schedule variances (SV, SPI), exceptions (redacted)
- **Auditor/ Admin**: Full access to all commercial data
- **Consultant Engineer**: Full access (acts as client's technical representative)
- **Procurement Officer**: Commitments & procurement data only; no cost forecasts

### 6.3 API Redaction Pattern (Existing)
```typescript
// From projectControlService.getFullReconciliation
function redactItemState(item, internal) {
  if (internal) return item;
  return {
    ...item,
    plannedBudgetMinor: null,
    earnedValueMinor: null,
    actualCostMinor: null,
    budgetAtCompletionMinor: null,
    boqRateMinor: null,
    exceptions: item.exceptions.map(e => ({ ...e, message: "[REDACTED]" })),
  };
}
```
Apply same pattern to forecast endpoints.

---

## 7. Proposed Phased Implementation Roadmap

### Phase 1: Foundation (No Schema Changes to Core Models)
| Task | Description | Dependencies |
|---|---|---|
| 1.1 | Add `estimatedRateMinor` to `BoqActivityLink` (optional) | Migration review |
| 1.2 | Create `ForecastSnapshot` model + migration | Migration review |
| 1.3 | Create `ForecastAdjustment` model + migration | Migration review |
| 1.4 | Build `forecastService` with `createSnapshot`, `getSnapshots`, `createAdjustment` | 1.1, 1.2, 1.3 |
| 1.5 | Add forecast endpoints: `POST /forecast/snapshots`, `GET /forecast/snapshots`, `POST /forecast/adjustments` | 1.4 |
| 1.6 | Implement quantity-based ETC: `Σ remainingQty × estimatedRateMinor` per BOQ item | 1.1 |
| 1.7 | Add forecast to project-control summary (redacted for non-internal) | 1.4, 1.6 |

### Phase 2: Unified Commitments & Cashflow
| Task | Description | Dependencies |
|---|---|---|
| 2.1 | Create unified commitment view: expenses + purchases + pending variations | Phase 1 complete |
| 2.2 | Add time-phased cashflow forecast (by month/quarter) | 1.6, 2.1 |
| 2.3 | Implement CPI-based fallback when item-level data incomplete | Phase 1 complete |
| 2.4 | Add forecast variance exceptions to project-control reconciliation | 1.7 |

### Phase 3: Advanced Forecasting & Integration
| Task | Description | Dependencies |
|---|---|---|
| 3.1 | Scenario modeling (best/worst/most likely) | Phase 2 complete |
| 3.2 | Integration with payment certificates & escrow | Phase 2 complete |
| 3.3 | Automated forecast variance alerts | Phase 2 complete |
| 3.4 | Client-facing forecast dashboard (redacted) | Phase 2 complete |

### Phase 4: Commercial Exposure Management
| Task | Description | Dependencies |
|---|---|---|
| 4.1 | Risk register linked to forecast adjustments | Phase 3 complete |
| 4.2 | Contingency drawdown tracking | Phase 3 complete |
| 4.3 | Provisional sum / prime cost forecasting | Phase 3 complete |
| 4.4 | Final account forecast reconciliation | Phase 3 complete |

---

## 8. Recommendation & Outstanding Risks

### 8.1 Recommendation
**Proceed with Phase 1 implementation** after schema migration review. The platform has:
- ✅ Solid expense tracking with corrections
- ✅ Procurement commitments with overlap handling
- ✅ BOQ with variations & allocations to programme
- ✅ Certified quantities with historical `asOf` queries
- ✅ EVM core + integration (PV, EV, AC, CPI, EAC)
- ✅ Project-control dashboard with privacy redaction
- ✅ Role-based access control with commercial sensitivity

The missing piece is **forward-looking estimation** (ETC/FFC) with **historical preservation** (snapshots) — exactly what Phase 1 delivers.

### 8.2 Outstanding Risks

| Risk | Severity | Mitigation |
|---|---|---|
| **Estimated rate maintenance** | Medium | Make `estimatedRateMinor` optional; default to BOQ rate; require QS review workflow |
| **Activity-level AC attribution remains synthetic** | Medium | Document limitation; Phase 2 adds cost-loading map; for now use proportional distribution with explicit disclaimer |
| **Double-counting across commitment types** | Low | `financeService` already handles purchase/expense overlap; Phase 2 unifies view |
| **Client pressure to see forecasts** | Medium | Strict redaction: CLIENT never sees AC, ETC, FFC, adjustments — only quantities & schedule variance |
| **Migration complexity** | Low | New models (`ForecastSnapshot`, `ForecastAdjustment`) are additive; no changes to BOQ, expenses, procurement |
| **Historical baseline drift** | Low | Snapshots reference `baselineId`; quantities from `asOf` certified measurements |
| **Audit trail completeness** | Low | All forecast actions go through `auditService`; adjustments immutable |

### 8.3 Go/No-Go Criteria for Phase 1
- [ ] Migration for `ForecastSnapshot`, `ForecastAdjustment`, `BoqActivityLink.estimatedRateMinor` reviewed and approved
- [ ] Privacy redaction pattern validated for forecast endpoints
- [ ] QS/PM authorization for forecast creation confirmed (CONTRACTOR role with project ownership)
- [ ] Integration test plan covering: snapshot creation, adjustment audit trail, redaction, historical comparison

---

## Appendix: Key File References

| Area | Files |
|---|---|
| Expense model & service | `backend/prisma/migrations/20261105081629_add_project_expenses/migration.sql`, `backend/src/services/finance.service.ts` |
| Procurement commitments | `backend/src/services/finance.service.ts` (lines 171-201), `backend/prisma/schema.prisma` (ProcurementRequest/Purchase/Delivery) |
| BOQ & Variations | `backend/src/services/boq.service.ts`, `backend/prisma/schema.prisma` (Boq, BoqItem, BoqVariation, BoqAdjustment) |
| BOQ-Activity Mapping | `backend/src/services/boqActivityMapping.service.ts`, `backend/prisma/schema.prisma` (BoqActivityLink) |
| Quantity Measurements | `backend/src/services/quantityMeasurement.service.ts`, `backend/prisma/schema.prisma` (QuantityMeasurement) |
| EVM Core | `backend/src/services/evm.service.ts` |
| EVM Integration | `backend/src/services/evm.integration.service.ts` |
| Project Control (A2.4) | `backend/src/services/projectControl.service.ts`, `backend/src/controllers/projectControl.controller.ts`, `backend/src/routes/projectControl.routes.ts` |
| Access Control | `backend/src/services/access.service.ts` |
| Audit Logging | `backend/src/services/audit.service.ts`, `backend/prisma/schema.prisma` (AuditLog) |

---

**End of Assessment**  
*No implementation performed. This document is for review and approval before Phase 1 migration and development.*