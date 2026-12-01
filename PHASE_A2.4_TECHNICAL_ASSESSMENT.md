# Phase A2.4: Integrated Cost and Quantity Control — Technical Gap Assessment

**Prepared:** 2026-11-22
**Status:** Assessment complete — no implementation performed
**Scope:** Integrated project cost and quantity control across BOQ, programme allocations, site measurements, expenses, EVM and historical performance.

## 1. Existing reusable components
- `backend/src/services/evm.service.ts` — core EVM engine (calculateEvm, aggregateEvm, calculateEvmSafe). Preserve unchanged.
- `backend/src/services/evm.integration.service.ts` — ~600 lines; PV/EV/AC, WBS leaf-only aggregation, baseline selection, privacy-aware outputs, time-phased/historical series.
- `backend/src/services/boqActivityMapping.service.ts` — BOQ-to-activity allocation links with plannedQuantity/rate/amount and available quantity checks.
- `backend/src/services/quantityMeasurement.service.ts` — measurement lifecycle DRAFT→SUBMITTED→REVIEWED→CERTIFIED/REJECTED/SUPERSEDED; certifiedTotal aggregation.
- `backend/src/services/boqCalculation.service.ts`, `boq.service.ts` — BOQ totals and valuation.
- `backend/src/services/projectControl.service.ts` — stub returning only boqCount + partial reconciliation.
- Authz: `access.service` assertCanRead/ManageProject; role-based visibility in EVM integration.

## 2. Identified gaps
1. No unified calculation model distinguishing BOQ quantity, planned allocated, measured, submitted, certified, remaining, earned value, actual cost, BAC per BOQ item/activity.
2. No reconciliation service aggregating: unallocated BOQ quantities, allocations exceeding BOQ, certified > planned, measurements without valid mappings, expenses without BOQ attribution, incomplete cost/quantity info, BOQ budget vs allocated vs EVM BAC differences.
3. No project-level integrated dashboard endpoint aggregating original BOQ value, allocated budget, certified value, actual expenses, remaining quantity/budget, planned vs earned, quantity progress, cost/schedule performance, warnings.
4. No drill-down links from totals to BOQ items/activities/measurements/expenses.
5. Frontend has no integrated project-control view (no references to projectControl).
6. Exceptions currently silently omitted; need explicit warnings/incomplete flags.
7. Risk of double counting summary activities in roll-ups (EVM integration already leaf-only; ensure new aggregations follow).
8. Role privacy: ensure contractor financial info not exposed to clients; reuse EVM client-safe filtering pattern.

## 3. Proposed implementation sequence
1. Extend `projectControl.service.ts` with a reconciliation + integrated summary model (read-only, no migrations).
2. Add calculation helpers for quantity lifecycle per BOQ item and per activity, reusing existing services (certifiedTotal, boq mappings, expenses).
3. Add exceptions/warnings array with codes; mark incomplete where data missing.
4. Add controller/route endpoints: reconciliation (existing), summary, drill-down by BOQ item/activity.
5. Add frontend project-control page consuming endpoints, with baseline/reporting date labels and drill-down.
6. Add tests: reconciliation, quantity lifecycle, expense attribution, totals, no double counting, historical compat, role-based responses, missing data.
7. Run backend/frontend tests, TS checks, lint.

## 4. Calculation and reconciliation rules (proposed)
- Quantities: measured/submitted/certified tracked separately; only CERTIFIED counts as progress.
- Earned value: certified quantity × rate (or percent complete × BAC for activities without quantity mapping).
- Actual cost: ACTIVE expenses only; exclude CORRECTED/VOID.
- Allocations must not exceed BOQ available quantity (base + approved variations).
- Summary activities excluded from roll-ups; leaf-only aggregation.
- Missing data → incomplete flag + reason, never invented values.
- Warnings rather than silent adjustments.

## 5. Role and privacy
- Reuse EVM privacy split: internal roles get cost metrics; clients receive PV/EV/SV/SPI only.
- Contractors: site progress/quantities/permitted commercial.
- QS: BOQ/measurements/allocations/commercial within permissions.
- Engineers: programme progress/measurements/exceptions.
- Consultants: review/certification within authority.
- Clients: approved/permitted info only.
- Admin/auditor: per existing policy.
- Never expose private contractor financials to clients/unauthorized consultants.

## 6. Boundaries respected
No payment/escrow changes, no auto-certification, no milestone/variation approval changes, no BOQ/baseline modifications, no EVM replacement, no migrations, no destructive ops, no secret changes.

## 7. Recommendation
NOT ACCEPT until implementation and tests complete; this document is assessment only.
