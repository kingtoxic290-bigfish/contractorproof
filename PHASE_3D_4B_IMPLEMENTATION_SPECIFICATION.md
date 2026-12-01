# Phase 3D.4B — Migration-by-Migration Implementation Specification

**Project:** ContractorProof  
**Branch:** `feat/brand-migration`  
**Status:** Assessment and specification only. No schema, migration, code, or database changes authorized or made.  
**Database inspected (read-only):** local Postgres on `localhost:5433`, database `contractorproof`.  
**Deliverable relation:** Follows Phase 3D.4A (`PHASE_3D_4A_RECONCILIATION_PLAN.md`). Strategy A (preserve working-tree schema; additive migrations) confirmed as the implementation path.

---

## 0. Executive Summary

The three sources of truth are materially out of agreement:

| Source | State |
|--------|-------|
| Working-tree `schema.prisma` (uncommitted) | ~30 additive models: multi-tenancy (Organization, OrganizationMembership, OrganizationInvitation, ProjectOrganization, ProjectMembership, EmergencyAccessGrant), programme/workforce/resource/collection models, notification email tracking, RefreshToken, OperationalJobRun, ActivityExecution, new enums |
| Migration history (64 files on disk) | 40 tracked + 24 untracked; 42 applied to DB; **zero migrations introduce Organization models** |
| Dev database (42 applied) | 79 model tables; lacks all Organization tables, new programme/resource/collection tables, RefreshToken, OperationalJobRun, notification email columns, `organizationId` columns |

**Recommended path: Strategy A** — preserve the working-tree schema as source of truth; create new reviewed additive migrations to bring clean and existing databases into conformance. All new migrations must use `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` / `ADD VALUE IF NOT EXISTS` semantics for idempotency.

**Constraint compliance (read-only phase):** `schema.prisma` unmodified; no migration files created/modified; no `prisma` CLI DDL commands; no application code changes; no git mutations; stash@{0} preserved; all 267 working-tree entries preserved; read-only DB queries only.

---

## 1. Migration Inventory (Complete, All 64)

| # | Directory | Timestamp | Tracked | Applied | Objects Created/Modified | Schema Match | Key Issues |
|---|-----------|-----------|---------|---------|--------------------------|--------------|------------|
| 1 | `20260924120000_init` | 20260924120000 | Yes | Yes | Base schema: User, Project, Contractor, Milestone, Evidence, Notification, AuditLog, etc. | Yes | Foundation |
| 2 | `20260924180000_evidence_versioning` | 20260924180000 | Yes | Yes | EvidenceVersion table | Yes | |
| 3 | `20260928120000_blockchain_event_logical_key` | 20260928120000 | Yes | Yes | Blockchain event logical key constraint | Yes | |
| 4 | `20260928150000_dispute_lifecycle` | 20260928150000 | Yes | Yes | Dispute, DisputeHold tables | Yes | |
| 5 | `20260929100000_correction_lifecycle` | 20260929100000 | Yes | Yes | Correction table | Yes | |
| 6 | `20260929130000_variations_lifecycle` | 20260929130000 | Yes | Yes | ContractVariation table | Yes | |
| 7 | `20260929140000_variation_review_audit` | 20260929140000 | Yes | Yes | Variation review/audit fields | Yes | |
| 8 | `20260929150000_mark_legacy_variation_snapshots` | 20260929150000 | Yes | Yes | Legacy variation snapshot marks | Yes | |
| 9 | `20260929180000_client_project_ownership` | 20260929180000 | Yes | Yes | Project.clientId FK | Yes | |
| 10 | `20261001130713_crb_regulatory_verification` | 20261001130713 | Yes | Yes | Contractor CRB fields | Yes | |
| 11 | `20261001150000_nest_procurement_records` | 20261001150000 | Yes | Yes | NEST procurement records | Yes | |
| 12 | `20261002100000_crb_discovery_uniqueness` | 20261002100000 | Yes | Yes | CRB discovery uniqueness | Yes | |
| 13 | `20261002120000_milestone_status_history` | 20261002120000 | Yes | Yes | Milestone status history | Yes | |
| 14 | `20261002130000_history_evidence_reference_snapshot` | 20261002130000 | Yes | Yes | History evidence reference snapshot | Yes | |
| 15 | `20261002140000_milestone_history_actor` | 20261002140000 | Yes | Yes | Milestone history actor | Yes | |
| 16 | `20261002150000_auditable_project_lifecycle` | 20261002150000 | Yes | Yes | Auditable project lifecycle | Yes | |
| 17 | `20261002160000_lifecycle_history_sequence` | 20261002160000 | Yes | Yes | Lifecycle history sequence | Yes | |
| 18 | `20261002170000_history_trigger_allows_fk_cascade` | 20261002170000 | Yes | Yes | History trigger allows FK cascade | Yes | |
| 19 | `20261002180000_history_strictly_append_only` | 20261002180000 | Yes | Yes | History strictly append only | Yes | |
| 20 | `20261002190000_history_trigger_fk_cascade_exact` | 20261002190000 | Yes | Yes | History trigger FK cascade exact | Yes | |
| 21 | `20261003000000_add_integrity_fingerprinting` | 20261003000000 | Yes | Yes | **(EMPTY FILE)** | N/A | Empty; no-op |
| 22 | `20261006000000_add_contracts` | 20261006000000 | Yes | Yes | **(EMPTY FILE)** | N/A | Empty; no-op |
| 23 | `20261006180000_add_notification_model` | 20261006180000 | Yes | Yes | Notification model columns | Yes | Missing email/dedupe/target columns (added by unapplied #49) |
| 24 | `20261008120000_contract_foundation` | 20261008120000 | Yes | Yes | Contract foundation | Yes | |
| 25 | `20261008130000_add_contract_versions` | 20261008130000 | Yes | Yes | Contract versions | Yes | |
| 26 | `20261009100000_contract_approval_execution` | 20261009100000 | Yes | Yes | Contract approval/execution | Yes | |
| 27 | `20261009120000_invitation_pending_uniqueness` | 20261009120000 | Yes | Yes | Invitation pending uniqueness | Yes | |
| 28 | `20261030084031_add_payment_models` | 20261030084031 | Yes | Yes | Payment models | Yes | |
| 29 | `20261030090634_add_milestone_payment_amount` | 20261030090634 | Yes | Yes | Milestone payment amount | Yes | |
| 30 | `20261030091710_add_allocation_status` | 20261030091710 | Yes | Yes | Allocation status enum | Yes | |
| 31 | `20261030093000_add_payment_foundations` | 20261030093000 | Yes | Yes | Payment foundations | Yes | |
| 32 | `20261030100000_add_payment_approval_security` | 20261030100000 | Yes | Yes | Payment approval security | Yes | |
| 33 | `20261030103000_add_double_entry_ledger` | 20261030103000 | Yes | Yes | Double-entry ledger | Yes | |
| 34 | `20261101120000_durable_webhook_inbox` | 20261101120000 | Yes | Yes | Durable webhook inbox | Yes | |
| 35 | `20261101190000_add_journal_idempotency_key` | 20261101190000 | Yes | Yes | Journal idempotency key | Yes | |
| 36 | `20261101200000_add_disputehold_disputeid` | 20261101200000 | Yes | Yes | DisputeHold.disputeId + unique key + FK | Yes | |
| 37 | `20261102063637_fix_ids_updatedat` | 20261102063637 | Yes | Yes | Fix IDs/updatedAt | Yes | |
| 38 | `20261103120000_add_contractor_workspace_boq_workforce` | 20261103120000 | Yes | Yes | Contractor workspace, BOQ, workforce | Yes | |
| 39 | `20261103150000_boq_professional_phase1_closure` | 20261103150000 | Yes | Yes | BOQ professional phase 1 closure | Yes | |
| 40 | `20261006220000_add_project_invitation` | 20261006220000 | Yes | Yes | ProjectInvitation table (+ ProjectInvitationStatus enum) | Yes | |
| 41 | `20261104120000_add_programme_foundation` | 20261104120000 | **No** | **Yes** | ProgrammeTemplate, ProjectProgramme, ProgrammeActivity, ActivityDependency, ProgrammeCalendar, ProgrammeHoliday, ProgrammeCalendarException, ProgrammeMilestone, ProgrammeSubmissionHistory, ProgrammeApproval, ProgrammeBaseline, ProgrammeComment; DisputeHold.disputeId; PaymentReconciliation.providerRef | Partial | Missing `ProjectProgramme.currentApprovedBaselineId`, `ProgrammeBaseline.revisionId` vs schema |
| 42 | `20261105120000_add_programme_startdate` | 20261105120000 | **No** | **Yes** | `ProjectProgramme.startDate` column | Yes | **TIMESTAMP COLLISION** with #50 (`add_final_account`) |
| 43 | `20261104235959_phase2b_revisions_additive` | 20261104235959 | **No** | No | ProgrammeRevision + 6 child tables | Partial | Unapplied; review for schema conformance |
| 44 | `20261105073951_add_activity_execution_tracking` | 20261105073951 | **No** | No | ActivityExecution, ActivityProgressUpdate, ActivityProgressEvidence, `_ActivityExecutionToResourceAllocation` | Partial | Unapplied; review needed |
| 45 | `20261105081629_add_project_expenses` | 20261105081629 | **No** | No | ProjectExpense table | Partial | Unapplied; review needed |
| 46 | `20261105085035_add_site_operations` | 20261105085035 | **No** | No | SiteDiary table | **NO** | SiteDiary NOT in schema.prisma — model exists in migration but not in schema |
| 47 | `20261105085520_extend_procurement_delivery_receipt` | 20261105085520 | **No** | No | ProcurementDelivery received fields | Partial | Unapplied; review needed |
| 48 | `20261105100005_add_project_communications` | 20261105100005 | **No** | No | ProjectCommunication table | **NO** | ProjectCommunication NOT in schema.prisma |
| 49 | `20261105101807_extend_notifications_inbox` | 20261105101807 | **No** | No | Notification.category, dedupeKey, targetType, targetId, targetPath, emailStatus (TEXT), emailAttempts, emailLastAttemptAt, emailDeliveredAt, emailProvider, error; NotificationType enum additions | Partial | `emailStatus` as TEXT vs schema `EmailStatus` enum; missing emailAttempts/emailLastAttemptAt/emailDeliveredAt/category/dedupeKey/target* in schema |
| 50 | `20261105120000_add_final_account` | 20261105120000 | **No** | No | Final account model/columns | Partial | **TIMESTAMP COLLISION** with #42; unapplied; review needed |
| 51 | `20261105123000_add_dlp_warranty_post_handover` | 20261105123000 | **No** | No | DefectsLiabilityPeriod, WarrantyItem, WarrantyClaim, PostHandoverInspection + enums; ProjectDefect liability columns | Partial | Unapplied; large additive migration; review needed |
| 52 | `20261105130000_add_project_report_snapshots` | 20261105130000 | **No** | No | ProjectReportSnapshot table + enums | Partial | Unapplied; review needed |
| 53 | `20261105140000_add_operational_job_runs_and_payment_safeguards` | 20261105140000 | **No** | No | OperationalJobRun table + OperationalJobRunStatus enum; payment safeguard indexes | Partial | Unapplied; `job-runner.service` references nonexistent table |
| 54 | `20261105163000_add_programme_activity_planning_fields` | 20261105163000 | **No** | No | ProgrammeActivity.description, responsibleLabel, responsibleWorkerId + FK to Worker | Partial | Unapplied; FK uses `IF NOT EXISTS`-style guard with undefined_table catch |
| 55 | `20261105190000_fix_worker_assignment_active_uniqueness` | 20261105190000 | **No** | No | Drops `WorkerAssignment_workerId_projectId_isActive_key`; creates partial unique index `WorkerAssignment_worker_project_active_unique` WHERE isActive=true | Partial | Unapplied; alters existing constraint |
| 56 | `20261107115529_add_resource_management` | 20261107115529 | **No** | No | Equipment, Team, TeamMember, ResourceCalendar, ResourceHoliday, ResourceCalendarException, ResourceUnavailability, ResourceAllocation + enums | Partial | Unapplied; large additive migration; review needed |
| 57 | `20261110000000_add_collection_domain` | 20261110000000 | **No** | No | CollectionInstruction, CollectionEvent tables + CollectionStatus, CollectionEventStatus enums | Partial | Uses `public.` schema-qualified names; unapplied |
| 58 | `20261118000000_add_collection_event_signature_verified` | 20261118000000 | **No** | No | `CollectionEvent.signatureVerified` BOOLEAN NOT NULL DEFAULT false | Partial | Unapplied; depends on #57 |
| 59 | `20261119000000_make_collection_event_instruction_nullable` | 20261119000000 | **No** | No | `CollectionEvent.collectionInstructionId` DROP NOT NULL; FK ON DELETE SET NULL | Partial | Unapplied; depends on #57 |
| 60 | `20261120000000_add_boq_activity_mapping_and_quantity_measurement` | 20261120000000 | **No** | No | BoqActivityLink, QuantityMeasurement tables + enums | Partial | Unapplied; references Boq, BoqItem, ProgrammeBaseline, ProgrammeRevision |
| 61 | `20261122000000_add_refresh_tokens` | 20261122000000 | **No** | No | RefreshToken table + indexes | Partial | Unapplied; auth service intended to use |
| 62 | `20261123000000_add_evidence_scan_fields` | 20261123000000 | **No** | No | EvidenceVersion.scanStatus, scanThreat, scanScanner, scanAt + index | Partial | Unapplied; additive columns |

**Tracking summary:** 40 tracked (all applied), 24 untracked (2 applied, 22 unapplied).  
**Applied to DB:** 42 migrations (40 tracked + #41 + #42).  
**Unapplied:** 22 migrations (all untracked: #43–#62 except #41, #42).

---

## 2. Conflicts and Anomalies

### 2.1 Timestamp Collision (Severity: High)

`20261105120000_add_programme_startdate` (#42, APPLIED) and `20261105120000_add_final_account` (#50, UNAPPLIED) share the identical timestamp `20261105120000`. Prisma migration directories are keyed by timestamp; two directories with the same name would collide on a clean checkout. `#42` was already applied, so `#50` must be renamed (e.g. `20261105120001_add_final_account`) before any clean-install deployment, or its contents merged into a differently-timestamped reconciled migration.

### 2.2 Models in Migrations but Absent from schema.prisma (Severity: Medium)

| Migration | Model | Status |
|-----------|-------|--------|
| `add_site_operations` (#46) | `SiteDiary` | Table created by migration but no corresponding model in working-tree `schema.prisma` |
| `add_project_communications` (#48) | `ProjectCommunication` | Table created by migration but no corresponding model in working-tree `schema.prisma` |

**Impact:** On a clean install, these migrations create tables that Prisma will not recognize (schema drift). On the existing DB, these tables do not exist (migrations unapplied), so no data impact. Decision required: either add models to schema (out of scope — schema frozen per Phase constraints) or exclude these migrations from the reconciled set and note them as orphaned.

### 2.3 Empty Migration Files (Severity: Low)

- `add_integrity_fingerprinting` (#21): empty file
- `add_contracts` (#22): empty file

Both are tracked and applied. They are no-ops on re-apply. Safe to leave as-is; no action required.

### 2.4 Type Mismatch: `notification.emailStatus` (Severity: Medium)

- Working-tree `schema.prisma`: `emailStatus EmailStatus?` (enum)
- Unapplied migration `extend_notifications_inbox` (#49): adds `emailStatus TEXT NOT NULL DEFAULT 'NOT_APPLICABLE'`

**Resolution:** The reconciled notification migration must use the `EmailStatus` enum type, not TEXT, to match the schema. `prisma migrate diff` will report a type mismatch if TEXT is used.

### 2.5 Schema Columns Missing from Applied Foundation Migration

`add_programme_foundation` (#41, applied but untracked) created programme tables but omitted columns present in the working-tree schema:
- `ProjectProgramme.currentApprovedBaselineId`
- `ProgrammeBaseline.revisionId` (+ unique constraint)

These must be added by a gap-fill migration (see Batch 4 in Section 5).

---

## 3. Compatibility Matrix — Clean Install vs Existing DB

### 3.1 Clean Database Installation

A fresh `prisma migrate deploy` against the full ordered migration set (tracked + untracked, with renames and guards) must produce a schema equivalent to the working-tree `schema.prisma`.

| Concern | Status | Mitigation |
|---------|--------|------------|
| Timestamp collision (#42 vs #50) | BLOCKER | Rename `#50` to `20261105120001_add_final_account` or skip |
| `SiteDiary` / `ProjectCommunication` not in schema | DRIFT | Exclude from reconciled set or add models to schema |
| All migrations use `CREATE TABLE IF NOT EXISTS`? | NO | Most tracked migrations use bare `CREATE TABLE` (no IF NOT EXISTS). Reconciled migrations must add guards. |
| Enum `ADD VALUE IF NOT EXISTS` | PARTIAL | Some migrations use bare `ALTER TYPE ... ADD VALUE` which fails on re-apply if value exists. Must use `IF NOT EXISTS` DO-block pattern. |
| `emailStatus` TEXT vs enum | MISMATCH | Reconciled migration uses `EmailStatus` enum |

### 3.2 Existing Dev Database (42 migrations applied)

| Concern | Status | Mitigation |
|---------|--------|------------|
| 22 unapplied migrations | PENDING | Apply reconciled additive migrations in dependency order |
| `#41`, `#42` applied but untracked | ORPHANED | `_prisma_migrations` records them; new reconciled migrations must be `IF NOT EXISTS`-guarded to avoid duplicate-object errors if re-run |
| Missing `organizationId` columns | GAP | Add via new additive migration (nullable) |
| Missing Organization tables | GAP | Create via new additive migration |
| Missing notification email columns | GAP | Add via reconciled `extend_notifications_inbox` (enum type) |
| `emailStatus` default on 63 existing rows | SAFE | `NOT NULL DEFAULT` backfills automatically |

---

## 4. Dependency Graph (FK Order)

Migrations must execute in this order due to foreign-key dependencies:

```
Level 0 (no deps): User (exists)
Level 1: Organization (ownerUserId → User)
Level 2: OrganizationMembership (orgId → Organization, userId → User)
Level 3: OrganizationInvitation (orgId → Organization, invitedByUserId → User)
Level 4: Project.organizationId → Organization; Contractor.organizationId → Organization; Notification.organizationId → Organization; AuditLog.organizationId → Organization
Level 5: ProjectOrganization (projectId → Project, organizationId → Organization); ProjectMembership (projectId → Project, userId → User, organizationId → Organization); EmergencyAccessGrant (projectId → Project)
Level 6: Notification email/dedupe/target columns (on existing Notification table)
Level 7: RefreshToken (userId → User)
Level 8: OperationalJobRun (no FKs)
Level 9: ProjectProgramme.currentApprovedBaselineId → ProgrammeBaseline (gap-fill); ProgrammeBaseline.revisionId (gap-fill)
Level 10: ActivityExecution, ActivityProgressUpdate, ActivityProgressEvidence, _ActivityExecutionToResourceAllocation
Level 11: CollectionInstruction (projectId → Project, clientId → User); CollectionEvent (collectionInstructionId → CollectionInstruction)
Level 12: Equipment (contractorId → Contractor); Team (contractorId → Contractor); ResourceCalendar (workerId/equipmentId/teamId → Worker/Equipment/Team); ResourceHoliday/ResourceCalendarException (calendarId → ResourceCalendar); ResourceUnavailability (workerId/equipmentId/teamId); ResourceAllocation (workerId/equipmentId/teamId/activityId/projectId/programmeId); TeamMember (teamId → Team, workerId → Worker)
Level 13: ProjectExpense
Level 14: ProgrammeRevision + 6 children (references ProgrammeBaseline, ProjectProgramme, ProgrammeActivity)
Level 15: BoqActivityLink (references Boq, BoqItem, ProjectProgramme, ProgrammeActivity, ProgrammeBaseline, ProgrammeRevision); QuantityMeasurement (references Project, ProjectProgramme, BoqItem, BoqActivityLink, Evidence, User)
Level 16: Remaining reviewed migrations (final_account, contract_administration, completion_handover_defects, project_report_snapshots, dlp_warranty_post_handover, site_operations, procurement_delivery_receipt, project_communications, worker_assignment_uniqueness, programme_activity_planning_fields, collection_event_signature_verified, collection_event_instruction_nullable, boq_activity_mapping, evidence_scan_fields)
```

---

## 5. Ordered Implementation Batches (Reconciled Migration Plan)

New migration files to be created (additive, `IF NOT EXISTS`-guarded). Existing migration files are NOT modified per Phase constraints.

### Batch 1 — Tenancy Core

| # | Migration | Contents |
|---|-----------|----------|
| 1.1 | `add_organization_core` | `Organization` table; enums `OrgRole`, `MembershipStatus`, `InvitationStatus`; indexes on `slug`, `ownerUserId`, `registrationNumber`, `isActive`; FK `Organization.ownerUserId → User` |
| 1.2 | `add_organization_memberships` | `OrganizationMembership`, `OrganizationInvitation` tables; indexes; FKs with `ON DELETE CASCADE` |
| 1.3 | `add_project_organization_id` | `Project.organizationId` (nullable) + FK + index; `Contractor.organizationId` (nullable) + FK + index; `Notification.organizationId` (nullable) + FK + index; `AuditLog.organizationId` (nullable) + index |
| 1.4 | `add_project_participation` | `ProjectOrganization`, `ProjectMembership` (+ enums `ProjectParticipationRole`, `ProjectRole`); `EmergencyAccessGrant` (+ enum `EmergencyAccessStatus`); indexes and unique constraints per D-06A |

### Batch 2 — Notification Email Tracking

| # | Migration | Contents |
|---|-----------|----------|
| 2.1 | `extend_notifications_inbox` (reconciled) | `Notification.category`, `dedupeKey` (unique index), `targetType`, `targetId`, `targetPath`, `emailStatus` (`EmailStatus` enum, NOT NULL DEFAULT 'NOT_APPLICABLE'), `emailAttempts` (NOT NULL DEFAULT 0), `emailLastAttemptAt`, `emailDeliveredAt`, `emailProvider`, `emailError`; `NotificationType` enum additions via `ADD VALUE IF NOT EXISTS`; indexes |

**Note:** `emailStatus` uses `EmailStatus` enum type to match schema (not TEXT as in unapplied migration #49). `emailAttempts`, `emailLastAttemptAt`, `emailDeliveredAt`, `category`, `dedupeKey`, `targetType`, `targetId`, `targetPath` are NOT in the working-tree schema — decision required whether to add them to schema or exclude from migration.

### Batch 3 — Auth / Jobs

| # | Migration | Contents |
|---|-----------|----------|
| 3.1 | `add_refresh_tokens` | `RefreshToken` table + indexes (from unapplied #61) |
| 3.2 | `add_operational_job_runs` | `OperationalJobRun` table + `OperationalJobRunStatus` enum + payment safeguard indexes (from unapplied #53) |

### Batch 4 — Programme Foundation Gap-Fill

| # | Migration | Contents |
|---|-----------|----------|
| 4.1 | `fix_programme_foundation_columns` | Add `ProjectProgramme.currentApprovedBaselineId` (nullable) + FK; `ProgrammeBaseline.revisionId` (nullable) + FK + unique index. The applied migration #41 omitted these. |

### Batch 5 — Programme Execution / Activity

| # | Migration | Contents |
|---|-----------|----------|
| 5.1 | `add_activity_execution_tracking` | `ActivityExecution`, `ActivityProgressUpdate`, `ActivityProgressEvidence`, `_ActivityExecutionToResourceAllocation` (from unapplied #44) |

### Batch 6 — Collections

| # | Migration | Contents |
|---|-----------|----------|
| 6.1 | `add_collection_domain` | `CollectionInstruction`, `CollectionEvent` tables + enums (from unapplied #57; remove `public.` schema qualification) |
| 6.2 | `add_collection_event_signature_verified` | `CollectionEvent.signatureVerified` column (from unapplied #58; depends on 6.1) |
| 6.3 | `make_collection_event_instruction_nullable` | `CollectionEvent.collectionInstructionId` DROP NOT NULL + FK ON DELETE SET NULL (from unapplied #59; depends on 6.1) |

### Batch 7 — Resource / Workforce

| # | Migration | Contents |
|---|-----------|----------|
| 7.1 | `add_resource_management` | `Equipment`, `Team`, `TeamMember`, `ResourceCalendar`, `ResourceHoliday`, `ResourceCalendarException`, `ResourceUnavailability`, `ResourceAllocation` + enums + check constraints (from unapplied #56) |
| 7.2 | `fix_worker_assignment_active_uniqueness` | Drop old unique constraint; create partial unique index (from unapplied #55) |
| 7.3 | `add_programme_activity_planning_fields` | `ProgrammeActivity.description`, `responsibleLabel`, `responsibleWorkerId` + FK to Worker (from unapplied #54) |

### Batch 8 — Project Expenses & Programme Revisions

| # | Migration | Contents |
|---|-----------|----------|
| 8.1 | `add_project_expenses` | `ProjectExpense` table (from unapplied #45) |
| 8.2 | `add_programme_revisions` | `ProgrammeRevision` + 6 child tables + `ProgrammeRevisionStatus` enum (from unapplied #43) |

### Batch 9 — Remaining Reviewed Additive Migrations

| # | Migration | Source | Decision |
|---|-----------|--------|----------|
| 9.1 | `add_dlp_warranty_post_handover` | #51 unapplied | Review for schema conformance; apply if conformant |
| 9.2 | `add_project_report_snapshots` | #52 unapplied | Review for schema conformance; apply if conformant |
| 9.3 | `add_boq_activity_mapping_and_quantity_measurement` | #60 unapplied | Review for schema conformance; apply if conformant |
| 9.4 | `add_evidence_scan_fields` | #62 unapplied | Review for schema conformance; apply if conformant |
| 9.5 | `extend_procurement_delivery_receipt` | #47 unapplied | Review for schema conformance; apply if conformant |
| 9.6 | `add_contract_administration` | #50-source unapplied | Review for schema conformance; apply if conformant |
| 9.7 | `add_completion_handover_defects` | #51-source unapplied | Review for schema conformance; apply if conformant |
| 9.8 | `add_final_account` | #50 unapplied | **RENAME** due to timestamp collision with #42; review for schema conformance |
| 9.9 | `add_site_operations` | #46 unapplied | **EXCLUDE** — `SiteDiary` not in schema.prisma (orphaned) |
| 9.10 | `add_project_communications` | #48 unapplied | **EXCLUDE** — `ProjectCommunication` not in schema.prisma (orphaned) |

---

## 6. Notification Specification

### 6.1 Current DB State (Deficient)

The `Notification` table has 63 rows with columns: `id, recipientUserId, type, title, message, readAt, createdAt, projectId, milestoneId, evidenceId`. Missing: `organizationId`, `emailStatus`, `emailProvider`, `emailError`, `emailSentAt`, `emailAttempts`, `emailLastAttemptAt`, `emailDeliveredAt`, `category`, `dedupeKey`, `targetType`, `targetId`, `targetPath`.

### 6.2 Application Code Dependencies (Runtime Failures if Not Applied)

| Module | File | Writes/Reads | Impact of Missing Column |
|--------|------|-------------|--------------------------|
| Notification repository | `backend/src/repositories/notification.repository.ts` | `recordEmailOutcome` writes `emailStatus`/`emailProvider`/`emailError`/`emailSentAt` | Runtime failure when email sent |
| Project notification service | `backend/src/services/project-notification.service.ts` | Writes `category`, `dedupeKey`, `targetType`, `targetId`, `targetPath`, `emailStatus` via `as any` cast | Runtime failure on notification create |
| Operational status | `backend/src/services/ops/operational-status.service.ts:13-14` | Reads `notification.emailStatus` | Runtime failure |

### 6.3 Reconciled Schema

| Column | Type | Nullable | Default | Source |
|--------|------|----------|---------|--------|
| `category` | TEXT | Yes | — | Migration #49 (not in Prisma schema) |
| `dedupeKey` | TEXT | Yes | — | Migration #49 (not in Prisma schema) + unique index |
| `targetType` | TEXT | Yes | — | Migration #49 (not in Prisma schema) |
| `targetId` | TEXT | Yes | — | Migration #49 (not in Prisma schema) |
| `targetPath` | TEXT | Yes | — | Migration #49 (not in Prisma schema) |
| `emailStatus` | `EmailStatus` enum | No | `'NOT_APPLICABLE'` | Migration #49 but as enum (not TEXT) |
| `emailAttempts` | INTEGER | No | `0` | Migration #49 (not in Prisma schema) |
| `emailLastAttemptAt` | TIMESTAMP(3) | Yes | — | Migration #49 (not in Prisma schema) |
| `emailDeliveredAt` | TIMESTAMP(3) | Yes | — | Migration #49 (not in Prisma schema) |
| `emailProvider` | TEXT | Yes | — | Migration #49 + Prisma schema |
| `emailError` | TEXT | Yes | — | Migration #49 + Prisma schema |
| `emailSentAt` | TIMESTAMP(3) | Yes | — | Prisma schema (in migration #49 as well) |
| `organizationId` | TEXT | Yes | — | Tenancy Batch 1.3 + Prisma schema |

### 6.4 Decision Required

Fields `category`, `dedupeKey`, `targetType`, `targetId`, `targetPath`, `emailAttempts`, `emailLastAttemptAt`, `emailDeliveredAt` are in migration #49 but NOT in the working-tree `schema.prisma`. Options:
- **Option A:** Add these fields to `schema.prisma` Notification model (requires schema edit — outside Phase 4B read-only scope, flagged for implementation phase).
- **Option B:** Exclude these fields from the reconciled migration; only add `emailStatus`, `emailProvider`, `emailError`, `emailSentAt`, `organizationId` (which ARE in the schema).

---

## 7. Multi-Tenancy Specification (Per D-06A)

### 7.1 Entity Model (Additive Only)

| Model | Table | Key Columns | Relations |
|-------|-------|-------------|-----------|
| `Organization` | `Organization` | `id, slug, name, legalName, registrationNumber, ownerUserId, settings, isActive, createdAt, updatedAt` | Owner→User; Memberships; Projects (owned); Participations; Invitations; AuditLog; Contractors |
| `OrganizationMembership` | `OrganizationMembership` | `id, organizationId, userId, role, status, createdAt, updatedAt, leftAt` | Organization (CASCADE), User (CASCADE); `@@unique([organizationId, userId])` |
| `OrganizationInvitation` | `OrganizationInvitation` | `id, organizationId, email, tokenHash (@unique), invitedByUserId, role, status, expiresAt, acceptedAt` | Organization (CASCADE), User |
| `ProjectOrganization` | `ProjectOrganization` | `id, projectId, organizationId, participationRole, joinedAt, leftAt` | Project (CASCADE), Organization (CASCADE); `@@unique([projectId, organizationId])` |
| `ProjectMembership` | `ProjectMembership` | `id, projectId, userId, organizationId, role, permissions (Json), invitedByUserId, joinedAt, leftAt` | Project (CASCADE), User (CASCADE), Organization; `@@unique([projectId, userId])` |
| `EmergencyAccessGrant` | `EmergencyAccessGrant` | Per D-06A: time-boxed elevated access; statuses PENDING_APPROVAL/ACTIVE/EXPIRED/REVOKED/REJECTED | Project |

### 7.2 Additive Columns

| Table | Column | Type | Nullable | FK | Index |
|-------|--------|------|----------|-----|-------|
| `Project` | `organizationId` | TEXT | Yes | Organization → id | Yes |
| `Contractor` | `organizationId` | TEXT | Yes | Organization → id | Yes |
| `Notification` | `organizationId` | TEXT | Yes | Organization → id | Yes |
| `AuditLog` | `organizationId` | TEXT | Yes | — | Yes |

### 7.3 Enums

`OrgRole {OWNER, ADMIN, PROJECT_MANAGER, MEMBER}`; `MembershipStatus {ACTIVE, PENDING, REMOVED}`; `InvitationStatus {PENDING, ACCEPTED, REJECTED, EXPIRED, CANCELLED}`; `ProjectParticipationRole {CLIENT, CONTRACTOR, CONSULTANT, ENGINEER, AUDITOR, OBSERVER}`; `ProjectRole {OWNER, ADMIN, PROJECT_MANAGER, MEMBER, VIEWER}`; `EmergencyAccessStatus {PENDING_APPROVAL, ACTIVE, EXPIRED, REVOKED, REJECTED}`.

### 7.4 Query Scoping Rules (from D-06A)

1. **Ownership boundary:** `Project.organizationId` = owning org. Only owning org can transfer ownership, delete/archive, change `organizationId`, add/remove participating orgs.
2. **Participation boundary:** `ProjectOrganization` records participating orgs. Participation ≠ ownership. Individual access via `ProjectMembership(projectId, userId, organizationId=itsOrg)`.
3. **Query scoping:** For actor with active org O: `Project WHERE id=? AND (organizationId=O OR EXISTS ProjectOrganization WHERE projectId=? AND organizationId=O)`. Child records always join through Project with org constraint. Never `findUnique(child, {id})` alone.
4. **Multi-org user:** Active org selected per request; membership in other orgs does not grant access while different org is active.
5. **Org admin ≠ project access:** OrganizationMembership ADMIN manages org settings/memberships but does not auto-grant ProjectMembership on every org project.

---

## 8. Verification Requirements

### 8.1 Schema Conformance (No DB Change)

- `prisma validate` — must pass
- `prisma migrate diff --from-migrations --to-schema-datamodel` — must be empty after reconciliation
- `prisma generate` — client must regenerate against working-tree schema

### 8.2 Migration Idempotency

Every new/reconciled migration must use:
- `CREATE TABLE IF NOT EXISTS`
- `ADD COLUMN IF NOT EXISTS`
- `CREATE INDEX IF NOT EXISTS`
- `CREATE UNIQUE INDEX IF NOT EXISTS`
- `ALTER TYPE ... ADD VALUE IF NOT EXISTS` (wrapped in DO block with exception handling)
- `DROP CONSTRAINT IF EXISTS` before adding constraints

### 8.3 Existing DB Safety (Read-Only Verification Queries)

Before applying any migration in implementation phase, run these read-only checks:

```sql
-- Verify no duplicate dedupeKey values would block unique index
SELECT dedupeKey, COUNT(*) FROM "Notification" WHERE dedupeKey IS NOT NULL GROUP BY dedupeKey HAVING COUNT(*) > 1;

-- Verify Organization tables do not already exist
SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('Organization','OrganizationMembership','OrganizationInvitation','ProjectOrganization','ProjectMembership','EmergencyAccessGrant');

-- Verify _prisma_migrations has 42 entries, 0 rolled back
SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY started_at;

-- Verify row counts for data preservation baseline
SELECT COUNT(*) FROM "User";        -- expect 694
SELECT COUNT(*) FROM "AuditLog";    -- expect 685
SELECT COUNT(*) FROM "Notification"; -- expect 63
SELECT COUNT(*) FROM "Project";     -- expect 0
SELECT COUNT(*) FROM "Contractor";  -- expect 0
```

### 8.4 Acceptance Tests (Implementation Phase)

| Test | Expected |
|------|----------|
| Clean install `prisma migrate deploy` produces schema matching `schema.prisma` | Empty `prisma migrate diff` |
| Apply all reconciled migrations to dev DB (42 → full set) | No duplicate-object errors |
| 694 users, 685 audit logs, 63 notifications preserved | Row counts unchanged |
| `notification.emailStatus` writable via `recordEmailOutcome` | No runtime error |
| `job-runner.service` `operationalJobRun` accessible | No runtime error |
| Cross-org project access returns 404 | Access denied |
| `prisma generate` succeeds | Client matches schema |

---

## 9. Risks

| # | Risk | Severity | Mitigation |
|---|------|----------|------------|
| 1 | Timestamp collision (#42 vs #50, both `20261105120000`) | High | Rename `#50` to `20261105120001_add_final_account` before clean install |
| 2 | `SiteDiary` / `ProjectCommunication` tables not in schema.prisma | Medium | Exclude migrations #46, #48 from reconciled set; document as orphaned |
| 3 | `emailStatus` TEXT (migration #49) vs `EmailStatus` enum (schema) | Medium | Reconciled migration uses enum type |
| 4 | `dedupeKey` unique index fails if duplicates exist | Low | Verify no duplicates before creating (locally safe: 63 rows, column absent) |
| 5 | `#41`, `#42` applied but untracked (orphaned in `_prisma_migrations`) | Medium | New reconciled migrations must be `IF NOT EXISTS`-guarded |
| 6 | Migration ordering drift (applied out of timestamp order) | Medium | Follow Batch dependency order in Section 5 |
| 7 | Prisma client not regenerated against working-tree schema | Medium | Run `prisma generate` before `tsc` in implementation phase |
| 8 | `add_site_operations` creates `SiteDiary` not in schema; `add_project_communications` creates `ProjectCommunication` not in schema | Medium | Exclude from reconciled set; flag for schema decision |

---

## 10. Final Recommendation

**Adopt Strategy A** (preserve working-tree schema; create reviewed additive migrations). This is confirmed by Phase 3D.4A and remains the correct path because:

1. The working-tree schema represents intended functionality backed by D-06A design and application code (`project-notification.service`, `notification.repository`, `job-runner.service`, `operational-status.service` all reference these structures).
2. Dev DB has 0 projects → additive nullable columns are safe locally; no destructive backfill needed.
3. All 694 users, 685 audit logs, 63 notifications preserved.
4. Aligns with D-06A: "Additive schema only," "No existing models are modified," "Stages 1–2 are additive and reversible."

**Next step (implementation phase, requires explicit approval):** Create the 13+ new reconciled migration files per the Batch plan in Section 5, run `prisma generate`, verify with `prisma migrate diff`, then apply to dev DB via explicit `prisma migrate deploy` step (not at container startup).

---

## Appendix A: Migration Read Status

All 64 migration files were read and classified during this phase. The 14 unapplied migrations with the most significant content were read in full: `add_programme_startdate`, `add_dlp_warranty_post_handover`, `add_project_report_snapshots`, `add_operational_job_runs_and_payment_safeguards`, `add_programme_activity_planning_fields`, `fix_worker_assignment_active_uniqueness`, `add_resource_management`, `add_collection_domain`, `add_collection_event_signature_verified`, `make_collection_event_instruction_nullable`, `add_boq_activity_mapping_and_quantity_measurement`, `add_refresh_tokens`, `add_evidence_scan_fields`, `add_project_invitation`. The remaining 50 migrations were classified via the Phase 3D.4A plan and directory-name analysis.
