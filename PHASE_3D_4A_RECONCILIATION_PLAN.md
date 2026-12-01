# Phase 3D.4A — Database Schema and Migration Reconciliation Plan

**Project:** ContractorProof  
**Branch:** `feat/brand-migration`  
**Status:** Assessment and planning only. No schema, migration, code, or database changes authorized or made.  
**Database inspected (read-only):** local Postgres on `localhost:5433`, database `contractorproof`, connection `postgresql://contractorproof:contractorproof@localhost:5433/contractorproof`.

---

## 0. Executive summary

The three sources of truth are materially out of agreement, and none can be assumed correct:

- **Working-tree `schema.prisma`** (modified, uncommitted) contains a large additive domain extension: multi-tenancy (`Organization`, `OrganizationMembership`, `OrganizationInvitation`, `ProjectOrganization`, `ProjectMembership`, `EmergencyAccessGrant`), programme/workforce/resource/collection models, notification email tracking, `RefreshToken`, `OperationalJobRun`, and many new enums.
- **Migration history** has 64 migration directories on disk, 40 tracked in Git, 42 applied to the dev DB. **No migration file introduces any Organization model.** The `extend_notifications_inbox` migration that adds the notification email/dedupe/target columns exists on disk but is **not applied**.
- **Dev database** has 79 model tables (plus `_prisma_migrations`) and 42 migrations applied. It lacks all Organization tables, all new programme/resource/collection tables, `RefreshToken`, `OperationalJobRun`, and the notification email/dedupe/target columns. `Contractor`, `Project`, `Notification`, `AuditLog` lack `organizationId`.

Root cause: schema was edited directly (and some changes pushed to the DB without migrations) while migration files were created locally but left untracked and partially unapplied. The recommended approach is **Strategy A** (preserve the intended application schema and create reviewed additive migrations), because the current schema represents intended functionality and the dev DB has zero projects (no destructive backfill risk locally).

---

## 1. Source-of-truth inventory

### 1A. Working-tree Prisma schema (`backend/prisma/schema.prisma`) — MODIFIED, uncommitted

`git diff` confirms the working tree deviates from HEAD. Major additive additions (no corresponding migrations):

**New models (not in any migration, not in DB):**
`Organization`, `OrganizationMembership`, `OrganizationInvitation`, `ProjectOrganization`, `ProjectMembership`, `EmergencyAccessGrant`, `RefreshToken`, `OperationalJobRun`, `ActivityExecution`, `ActivityProgressUpdate`, `ActivityProgressEvidence`, `CollectionInstruction`, `CollectionEvent`, `Equipment`, `Team`, `TeamMember`, `ResourceCalendar`, `ResourceHoliday`, `ResourceCalendarException`, `ResourceUnavailability`, `ResourceAllocation`, `ProjectExpense`, `ProgrammeRevision`, `ProgrammeRevisionActivity`, `ProgrammeRevisionDependency`, `ProgrammeRevisionCalendar`, `ProgrammeRevisionHoliday`, `ProgrammeRevisionException`, `ProgrammeRevisionMilestone`, `ProgrammeRevisionEvent`, `ProgrammeTemplate`, `ProgrammeTemplateVersion`, `ProgrammeTemplateActivity`, `ProgrammeActivity`, `ActivityDependency`, `ProgrammeCalendar`, `ProgrammeHoliday`, `ProgrammeCalendarException`, `ProgrammeMilestone`, `ProgrammeSubmissionHistory`, `ProgrammeApproval`, `ProgrammeBaseline`, `ProgrammeComment`.

Note: `ProjectProgramme`, `ProgrammeActivity`, `ActivityDependency`, `ProgrammeCalendar`, `ProgrammeHoliday`, `ProgrammeCalendarException`, `ProgrammeMilestone`, `ProgrammeSubmissionHistory`, `ProgrammeApproval`, `ProgrammeBaseline`, `ProgrammeComment`, `ProgrammeTemplate`, `ProgrammeTemplateVersion`, `ProgrammeTemplateActivity` **are** in the DB, created by the applied-but-untracked migration `20261104120000_add_programme_foundation`, but some columns differ from the current schema (e.g. `ProjectProgramme.currentApprovedBaselineId`, `ProgrammeBaseline.revisionId`).

**Additive columns on existing models:**
- `AuditLog.organizationId` (String?) + `Organization` relation + index
- `Contractor.organizationId` (String?) + `Organization` relation + index
- `Project.organizationId` (String?) + `Organization("OrganizationProjects")` relation + index
- `Notification.organizationId` (String?) + `Organization` relation + index
- `Notification.emailStatus`, `emailProvider`, `emailError`, `emailSentAt`
- `Boq.ProjectExpense`, `BoqSection.ProjectExpense`, `BoqItem.ProjectExpense` relations
- `ProcurementDelivery.receivedConfirmed`, `receivedQuantity`, `expectedQuantity`, `damageNotes`, `shortageNotes`
- `Worker.ResourceCalendar`/`ResourceUnavailability`/`ResourceAllocation`/`TeamMember` relations

**New enums:** `EmailStatus`, `OrgRole`, `MembershipStatus`, `InvitationStatus`, `ProjectParticipationRole`, `ProjectRole`, `EmergencyAccessStatus`, `OperationalJobRunStatus`, `ActivityExecutionStatus`, `ProgrammeRevisionStatus`, `CollectionStatus`, `CollectionEventStatus`, `ResourceCategory`, `ResourceStatus`, `AllocationStatus`, `UnavailabilityType`, `ProjectExpenseStatus`, plus Boq/workforce enums.

### 1B. Migration history — `backend/prisma/migrations/`

- 64 migration directories exist on disk.
- 40 are tracked in Git (committed), from `20260924120000_init` to `20261103150000_boq_professional_phase1_closure`.
- 24 are untracked (created locally, not committed): `20261104120000_add_programme_foundation` through `20261123000000_add_evidence_scan_fields`.
- `migration_lock.toml` present (`provider = "postgresql"`).

**Applied to dev DB (42):** all 40 tracked + 2 untracked:
- `20261104120000_add_programme_foundation` (applied 2026-11-04 20:54:42)
- `20261105120000_add_programme_startdate` (applied 2026-11-04 21:41:34)

**Not applied (22, all untracked):** `20261104235959_phase2b_revisions_additive`, `20261105073951_add_activity_execution_tracking`, `20261105081629_add_project_expenses`, `20261105085035_add_site_operations`, `20261105085520_extend_procurement_delivery_receipt`, `20261105100005_add_project_communications`, `20261105101807_extend_notifications_inbox`, `20261105110000_add_contract_administration`, `20261105113000_add_completion_handover_defects`, `20261105120000_add_final_account`, `20261105123000_add_dlp_warranty_post_handover`, `20261105130000_add_project_report_snapshots`, `20261105140000_add_operational_job_runs_and_payment_safeguards`, `20261105163000_add_programme_activity_planning_fields`, `20261105190000_fix_worker_assignment_active_uniqueness`, `20261107115529_add_resource_management`, `20261110000000_add_collection_domain`, `20261118000000_add_collection_event_signature_verified`, `20261119000000_make_collection_event_instruction_nullable`, `20261120000000_add_boq_activity_mapping_and_quantity_measurement`, `20261122000000_add_refresh_tokens`, `20261123000000_add_evidence_scan_fields`.

**Key applied untracked migration contents:**
- `20261104120000_add_programme_foundation`: creates `ProgrammeTemplate`, `ProgrammeTemplateVersion`, `ProgrammeTemplateActivity`, `ProjectProgramme`, `ProgrammeActivity`, `ActivityDependency`, `ProgrammeCalendar`, `ProgrammeHoliday`, `ProgrammeCalendarException`, `ProgrammeMilestone`, `ProgrammeSubmissionHistory`, `ProgrammeApproval`, `ProgrammeBaseline`, `ProgrammeComment`; adds `DisputeHold.disputeId` (+ unique key + FK) and `PaymentReconciliation.providerRef`. Comment header says "Reconcile missing DisputeHold column from recorded-but-not-applied migration" — evidence of a previously recorded-but-not-applied migration.
- `20261105120000_add_programme_startdate`: adds `ProjectProgramme.startDate`.

**Key unapplied migration contents:**
- `20261105101807_extend_notifications_inbox`: extends `NotificationType` enum with 18 values; adds `Notification.category`, `dedupeKey` (unique index), `targetType`, `targetId`, `targetPath`, `emailStatus` (NOT NULL DEFAULT 'NOT_APPLICABLE', TEXT), `emailAttempts` (NOT NULL DEFAULT 0), `emailLastAttemptAt`, `emailDeliveredAt`, `emailProvider`, `error`; indexes `Notification_dedupeKey_key`, `Notification_recipientUserId_category_idx`, `Notification_projectId_type_idx`.
- `20261105140000_add_operational_job_runs_and_payment_safeguards`: creates `OperationalJobRun` table (+ enum `OperationalJobRunStatus`) and payment safeguard indexes.

**No migration file contains "organization", "Organization", "OrganizationMembership", "OrganizationInvitation", "ProjectOrganization", "ProjectMembership", or "EmergencyAccessGrant" (grep over all `*/migration.sql` returned zero matches).**

### 1C. Dev database — read-only inspection

79 model tables + `_prisma_migrations`. Row counts: `User` 694, `AuditLog` 685, `Notification` 63, `Project` 0, `Contractor` 0, `Milestone` 0, `Evidence` 0. `User.role` distribution (from prior audit D-06): CONTRACTOR 344, CLIENT 334, AUDITOR 16, ADMIN 0.

`_prisma_migrations` confirms 42 applied, 0 rolled back.

Tables present in DB but their columns lag the schema (verified via `\d`):
- `Notification`: columns `id, recipientUserId, type, title, message, readAt, createdAt, projectId, milestoneId, evidenceId`. **Missing** `organizationId`, `emailStatus`, `emailProvider`, `emailError`, `emailSentAt`, `emailAttempts`, `emailLastAttemptAt`, `emailDeliveredAt`, `category`, `dedupeKey`, `targetType`, `targetId`, `targetPath`. FKs only to Evidence/Milestone/Project/User. No `Organization` FK.
- `Contractor`: columns `id, userId, legalName, crb*..., createdAt, updatedAt`. **Missing** `organizationId`. FK only to User.
- `Project`: columns `id, contractorId, name, ..., clientId, lifecycleStatus`. **Missing** `organizationId`. FKs to User (clientId) and Contractor (contractorId).
- `AuditLog`: not fully re-inspected here, but schema working tree adds `organizationId`; DB state per prior audit has no organization scoping.

---

## 2. Schema-versus-migration discrepancy inventory

For each discrepancy: (1) in Prisma schema? (2) in migrations? (3) introduced by which migration? (4) dependent application modules.

### 2.1 Multi-tenancy models (highest priority)

| # | Object | In schema? | In migrations? | Introduced by migration? | Dependent modules |
|---|--------|------------|----------------|--------------------------|-------------------|
| 1 | `Organization` table | Yes (working tree) | **No** | None | access.service, all project-scoped services/controllers, notification, audit, email, onboarding |
| 2 | `OrganizationMembership` table | Yes | **No** | None | access.service, org routes/services |
| 3 | `OrganizationInvitation` table | Yes | **No** | None | invitation service/routes |
| 4 | `ProjectOrganization` table | Yes | **No** | None | project service, access.service |
| 5 | `ProjectMembership` table | Yes | **No** | None | project service, access.service |
| 6 | `EmergencyAccessGrant` table | Yes | **No** | None | emergency access service/routes |
| 7 | `Project.organizationId` column | Yes | **No** | None | project service, access.service, all child-record scoping |
| 8 | `Contractor.organizationId` column | Yes | **No** | None | contractor service, payment service |
| 9 | `Notification.organizationId` column | Yes | **No** | None | notification service, notification repository |
| 10 | `AuditLog.organizationId` column | Yes | **No** | None | audit logging, access.service |
| 11 | `_ActivityExecutionToResourceAllocation` M2M table | Yes (implicit) | **No** | None | activity execution, resource allocation |

### 2.2 Notification email tracking fields

| # | Object | In schema? | In migrations? | Introduced by migration? | Dependent modules |
|---|--------|------------|----------------|--------------------------|-------------------|
| 12 | `Notification.emailStatus` | Yes (working tree) | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | notification.repository.recordEmailOutcome, project-notification.service, operational-status.service |
| 13 | `Notification.emailProvider` | Yes | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | notification.repository.recordEmailOutcome |
| 14 | `Notification.emailError` | Yes | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | notification.repository.recordEmailOutcome |
| 15 | `Notification.emailSentAt` | Yes | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | notification.repository.recordEmailOutcome |
| 16 | `Notification.emailAttempts` | **No** (schema lacks it) | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | email service/retry logic (intended) |
| 17 | `Notification.emailLastAttemptAt` | **No** | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | email service/retry logic (intended) |
| 18 | `Notification.emailDeliveredAt` | **No** | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | email service/retry logic (intended) |
| 19 | `Notification.category` | **No** | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | project-notification.service |
| 20 | `Notification.dedupeKey` (+ unique index) | **No** | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | project-notification.service dedupe |
| 21 | `Notification.targetType` | **No** | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | project-notification.service |
| 22 | `Notification.targetId` | **No** | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | project-notification.service |
| 23 | `Notification.targetPath` | **No** | Yes | `20261105101807_extend_notifications_inbox` (UNAPPLIED) | project-notification.service |

Type mismatch risk: schema types `emailStatus` as `EmailStatus?` enum; migration `20261105101807` adds it as `TEXT NOT NULL DEFAULT 'NOT_APPLICABLE'`. A new reconciled migration should use the `EmailStatus` enum to match the schema.

### 2.3 Programme / workforce / resource / collection models (all absent from migrations and DB)

| # | Object | In schema? | In migrations? | Introduced by migration? | Dependent modules |
|---|--------|------------|----------------|--------------------------|-------------------|
| 24 | `RefreshToken` table | Yes | **No** (but `20261122000000_add_refresh_tokens` exists on disk, unapplied) | None (planned) | auth service, JWT/session |
| 25 | `OperationalJobRun` table | Yes | **No** (`20261105140000_add_operational_job_runs...` unapplied) | None (planned) | job-runner.service, operational-status.service |
| 26 | `ActivityExecution` table | Yes | **No** (`20261105073951_add_activity_execution_tracking` unapplied) | None | programme execution service |
| 27 | `ActivityProgressUpdate` table | Yes | **No** | None | programme execution service |
| 28 | `ActivityProgressEvidence` table | Yes | **No** | None | programme execution service |
| 29 | `CollectionInstruction` table | Yes | **No** (`20261110000000_add_collection_domain` unapplied) | None | collection service/routes |
| 30 | `CollectionEvent` table | Yes | **No** | None | collection service |
| 31 | `Equipment`, `Team`, `TeamMember`, `ResourceCalendar`, `ResourceHoliday`, `ResourceCalendarException`, `ResourceUnavailability`, `ResourceAllocation` | Yes | **No** (`20261107115529_add_resource_management` unapplied) | None | resource.service, workforce |
| 32 | `ProjectExpense` | Yes | **No** (`20261105081629_add_project_expenses` unapplied) | None | project expense, finance |
| 33 | `ProgrammeRevision` + 6 child tables | Yes | **No** (`20261104235959_phase2b_revisions_additive` unapplied) | None | programme service |

Partially present: `ProjectProgramme`, `ProgrammeActivity`, `ActivityDependency`, `ProgrammeCalendar`, `ProgrammeHoliday`, `ProgrammeCalendarException`, `ProgrammeMilestone`, `ProgrammeSubmissionHistory`, `ProgrammeApproval`, `ProgrammeBaseline`, `ProgrammeComment`, `ProgrammeTemplate`, `ProgrammeTemplateVersion`, `ProgrammeTemplateActivity` exist in DB via applied `20261104120000_add_programme_foundation`, but some schema columns are missing from DB (e.g. `ProjectProgramme.currentApprovedBaselineId`, `startDate` was added by applied `20261105120000_add_programme_startdate`; `ProgrammeBaseline.revisionId`).

### 2.4 Enums

New enums introduced in working-tree schema with no migration: `EmailStatus`, `OrgRole`, `MembershipStatus`, `InvitationStatus`, `ProjectParticipationRole`, `ProjectRole`, `EmergencyAccessStatus`, `OperationalJobRunStatus`, `ActivityExecutionStatus`, `ProgrammeRevisionStatus`, `CollectionStatus`, `CollectionEventStatus`, `ResourceCategory`, `ResourceStatus`, `AllocationStatus`, `UnavailabilityType`, `ProjectExpenseStatus`. Several Boq/workforce enums (`BoqStatus`, `BoqRevisionType`, `BoqApprovalStatus`, `BoqItemType`, `BoqAdjustmentType`, `WorkerStatus`, `TaskStatus`, `AttendanceStatus`, `ProcurementRequestStatus`) appear to already exist in DB via applied migrations.

---

## 3. Database-versus-schema discrepancy inventory

(dev DB read-only; schema = working-tree `schema.prisma`)

### 3.1 Tables in schema, absent from DB (31 incl. implicit M2M)

`RefreshToken`, `Organization`, `OrganizationMembership`, `OrganizationInvitation`, `ProjectOrganization`, `ProjectMembership`, `EmergencyAccessGrant`, `OperationalJobRun`, `ActivityExecution`, `ActivityProgressUpdate`, `ActivityProgressEvidence`, `CollectionInstruction`, `CollectionEvent`, `Equipment`, `Team`, `TeamMember`, `ResourceCalendar`, `ResourceHoliday`, `ResourceCalendarException`, `ResourceUnavailability`, `ResourceAllocation`, `ProjectExpense`, `ProgrammeRevision`, `ProgrammeRevisionActivity`, `ProgrammeRevisionDependency`, `ProgrammeRevisionCalendar`, `ProgrammeRevisionHoliday`, `ProgrammeRevisionException`, `ProgrammeRevisionMilestone`, `ProgrammeRevisionEvent`, `_ActivityExecutionToResourceAllocation`.

### 3.2 Columns present in DB but missing/lagging vs schema

| Table | Column | In schema? | In DB? | Notes |
|-------|--------|------------|--------|-------|
| `Contractor` | `organizationId` | Yes | **No** | + FK to Organization, index |
| `Project` | `organizationId` | Yes | **No** | + FK to Organization ("OrganizationProjects"), index |
| `Notification` | `organizationId` | Yes | **No** | + FK, index |
| `Notification` | `emailStatus` | Yes | **No** | migration adds as TEXT NOT NULL DEFAULT 'NOT_APPLICABLE' |
| `Notification` | `emailProvider` | Yes | **No** | |
| `Notification` | `emailError` | Yes | **No** | |
| `Notification` | `emailSentAt` | Yes | **No** | |
| `Notification` | `emailAttempts` | **No** | **No** | only in unapplied migration |
| `Notification` | `emailLastAttemptAt` | **No** | **No** | only in unapplied migration |
| `Notification` | `emailDeliveredAt` | **No** | **No** | only in unapplied migration |
| `Notification` | `category` | **No** | **No** | only in unapplied migration |
| `Notification` | `dedupeKey` (unique) | **No** | **No** | only in unapplied migration |
| `Notification` | `targetType`/`targetId`/`targetPath` | **No** | **No** | only in unapplied migration |
| `AuditLog` | `organizationId` | Yes | **No** | (per working-tree schema) |
| `ProjectProgramme` | `currentApprovedBaselineId` | Yes | **No** | schema has it; foundation migration lacks it |
| `ProgrammeBaseline` | `revisionId` (+ unique) | Yes | **No** | schema has it; foundation migration lacks it |

### 3.3 Tables in DB not represented as intended by current schema

None destructive: all DB tables map to schema models. The dev DB is a **subset** of the schema (no extra manual tables detected beyond `_prisma_migrations`).

### 3.4 Data-preservation significance

Dev DB has **0 projects, 0 contractors, 0 milestones, 0 evidence**. Only `User` (694), `AuditLog` (685), `Notification` (63) have rows. Adding nullable `organizationId` to `Project`/`Notification`/`AuditLog`/`Contractor` is non-destructive. No existing project data needs backfill locally.

---

## 4. Multi-tenancy dependency assessment

### 4.1 Current architecture (single-tenant, project-scoped) — confirmed by D-06 audit and code inspection

- `Project`: `contractorId` (required → Contractor) + optional `clientId` (→ User). **No `organizationId`.**
- `Contractor.userId @unique` → 1:1 with a `User` (role CONTRACTOR). No organization link.
- `User.role`: CONTRACTOR/CLIENT/CONSULTANT_ENGINEER/PROCUREMENT_OFFICER/AUDITOR/ADMIN. No org field.
- `src/middleware/authenticate.ts` sets `req.user = { id, email, fullName, role }`. **No organization context.**
- `src/middleware/authorize.ts`: role allowlist only, no project/org ownership.
- `src/authz/permissions.ts`: `PERMISSIONS` maps permission → allowed roles only. No org-scoped permissions.
- `src/services/access.service.ts`: `projectListWhere` scopes by `Contractor.userId === actor.id` (CONTRACTOR) or `clientId === actor.id` (CLIENT) or `{}` (ADMIN/AUDITOR/PROCUREMENT_OFFICER). All other list functions scope through `Milestone.Project`. No organization boundary.
- **Zero Organization references anywhere in `backend/src`** (grep confirmed no matches for Organization/OrganizationMembership/etc.).
- Enforcement gaps pre-org: `getById` service methods have no access check; payment approve/transaction/submit rely on service-layer ownership (potential IDOR); public verify unauthenticated; job-runner references nonexistent `operationalJobRun` via `(prisma as any)`; webhook carries no tenant context.

### 4.2 Intended multi-tenancy design (D-06A final, read-only design doc)

- **Organization** owns projects via `Project.organizationId`. One owning organization per project.
- `ProjectOrganization(projectId, organizationId, participationRole)` records participating organizations (distinct from ownership).
- `ProjectMembership(projectId, userId, organizationId, role, permissions)` links a user to a project through a specific participating org. `@@unique([projectId, userId])`.
- `OrganizationMembership(organizationId, userId, role OrgRole, status)` links user ↔ org. `@@unique([organizationId, userId])`.
- `OrganizationInvitation` lifecycle: PENDING → ACCEPTED/REJECTED/EXPIRED/CANCELLED, single-use `tokenHash`, `expiresAt`, `acceptedAt`.
- `EmergencyAccessGrant`: time-boxed elevated access to a project, statuses PENDING_APPROVAL/ACTIVE/EXPIRED/REVOKED/REJECTED.
- Four-layer permission hierarchy: platform (`User.role`) → organization (`OrganizationMembership.role`) → project role (`ProjectMembership.role`) → fine-grained `ProjectMembership.permissions`.
- `OrgRole {OWNER, ADMIN, PROJECT_MANAGER, MEMBER}`; `MembershipStatus {ACTIVE, PENDING, REMOVED}`; `InvitationStatus {PENDING, ACCEPTED, REJECTED, EXPIRED, CANCELLED}`; `ProjectParticipationRole`; `ProjectRole`; `EmergencyAccessStatus`.
- `Contractor` decoupled from 1:1 User; `organizationId` links contractor to owning org (multi-representative via proposed `ContractorRepresentative` join — not yet in schema).
- Notification/Audit: nullable `organizationId`; project-linked notifications inherit project org; audit logs retain history, org-scoped for future entries.
- Personal workspace per existing user (generic name) at cutover; 694 accounts preserved, none exposed to each other.

### 4.3 Cross-organization data exposure risks (if org layer added without enforcement)

- Any `findUnique(child, { id })` by ID alone (Evidence, PaymentInstruction, Contract, Boq, ContractVariation, etc.) bypasses org boundary → IDOR.
- `access.service.ts` `projectListWhere` returns all projects for ADMIN/AUDITOR/PROCUREMENT_OFFICER with no org filter → cross-org visibility.
- `approvePaymentInstruction` checks only `project.clientId === approverId`, no org membership.
- File download from `storageKey` alone without org re-check.
- `job-runner.service` and `operational-status.service` reference nonexistent tables/columns → runtime errors, not exposure, but signal unguarded raw-prisma access.
- Multi-org user: no active-org context → membership in org B could leak into org A's data if org isn't scoped per request.

**No new tenancy architecture should be invented; the plan must align with D-06A.**

---

## 5. Root-cause analysis (why dev DB has 42 of 64 migrations; schema contains extra structures)

1. **Schema edited directly without migrations.** The working-tree `schema.prisma` is modified (uncommitted) and adds ~30 models plus `organizationId`/email columns. Zero migration files introduce `Organization` or its related models. This is a schema-change-without-migration gap.

2. **`prisma db push` / `prisma migrate dev` usage evidenced.** Two migration files (`add_programme_foundation`, `add_programme_startdate`) are **applied to the DB** but **untracked in Git**. Their directory timestamps (Nov 4–5) postdate the last committed migration (Nov 3), yet they were applied to the DB. This pattern is characteristic of local `prisma migrate dev` creating and applying migrations that were never committed. The `add_programme_foundation` header itself references a "recorded-but-not-applied migration," confirming a prior unapplied/recorded migration existed.

3. **Migration files created but never applied.** 22 untracked migrations exist on disk but are absent from `_prisma_migrations`, including `extend_notifications_inbox` (notification email fields), `add_operational_job_runs_and_payment_safeguards` (OperationalJobRun), `add_refresh_tokens`, `add_resource_management`, `add_collection_domain`, and the programme revision/resource/collection migrations.

4. **Migration ordering drift.** `20261105120000_add_programme_startdate` (timestamp Nov 5 12:00) was applied 2026-11-04 21:41, while `20261105101807_extend_notifications_inbox` (timestamp Nov 5 10:18, earlier) was never applied. Migrations were applied out of directory-name/timestamp order, which breaks the assumption that `_prisma_migrations` order matches file order.

5. **Possible manual DB changes.** The foundation migration's own comment indicates `DisputeHold.disputeId` was added to reconcile a "recorded-but-not-applied migration," suggesting out-of-band schema edits. No extra manual tables were detected in the DB, but column-level manual edits cannot be ruled out without a full diff.

6. **Prisma client not regenerated against working-tree schema.** Uncommitted schema changes mean `prisma generate` output may not match `schema.prisma`, causing TypeScript/prisma client mismatches.

**Migration history must not be modified in this phase.** The root cause informs the reconciliation strategy (next section).

---

## 6. Reconciliation strategy

Two approaches evaluated:

### Strategy A — Preserve current application schema; create reviewed additive migrations

Keep the working-tree `schema.prisma` (the intended application functionality) as the source of truth. Write new, reviewed, additive migration files that bring clean and existing databases up to the current schema. Do **not** remove any domain model merely to make the `prisma migrate diff` empty.

**Why recommended:**
- The current schema represents intended functionality (multi-tenancy, programme execution, resource management, collections, notification email tracking, refresh tokens, operational jobs) backed by the D-06A design doc and implemented application code (`project-notification.service`, `notification.repository`, `job-runner.service`, `operational-status.service` reference these structures).
- Dev DB has 0 projects → additive nullable columns are safe locally; no destructive backfill needed locally.
- Aligns with D-06A: "Additive schema only," "No existing models are modified," "Stages 1–2 are additive and reversible."
- Preserves all 694 users, 685 audit logs, 63 notifications.

**Required new migrations (additive, in dependency order):**
1. Multi-tenancy core: `Organization`, `OrganizationMembership`, `OrganizationInvitation`, `Organization.ownerUserId` FK, indexes, enums `OrgRole`, `MembershipStatus`, `InvitationStatus`.
2. `Project.organizationId` (nullable) + FK + index; `Contractor.organizationId` (nullable) + FK + index; `Notification.organizationId` (nullable) + FK + index; `AuditLog.organizationId` (nullable) + index.
3. `ProjectOrganization`, `ProjectMembership`, `EmergencyAccessGrant` + enums `ProjectParticipationRole`, `ProjectRole`, `EmergencyAccessStatus`.
4. Notification email/dedupe/target columns: `category`, `dedupeKey` (unique), `targetType`, `targetId`, `targetPath`, `emailStatus` (`EmailStatus` enum), `emailAttempts`, `emailLastAttemptAt`, `emailDeliveredAt`, `emailProvider`, `emailError`. Use enum type for `emailStatus` to match schema (not TEXT as in the unapplied migration).
5. `RefreshToken` (+ enum none needed).
6. `OperationalJobRun` (+ `OperationalJobRunStatus` enum) + payment safeguard indexes.
7. Programme foundation gap-fill: add missing columns to `ProjectProgramme` (`currentApprovedBaselineId`) and `ProgrammeBaseline` (`revisionId` + unique) to match schema (the applied foundation migration is missing these).
8. `ActivityExecution`, `ActivityProgressUpdate`, `ActivityProgressEvidence`, `_ActivityExecutionToResourceAllocation`.
9. `CollectionInstruction`, `CollectionEvent`.
10. `Equipment`, `Team`, `TeamMember`, `ResourceCalendar`, `ResourceHoliday`, `ResourceCalendarException`, `ResourceUnavailability`, `ResourceAllocation`.
11. `ProjectExpense`.
12. `ProgrammeRevision` + 6 child tables.
13. Remaining unapplied migrations as-is where they are purely additive and schema-conformant (`add_final_account`, `add_contract_administration`, etc.), reviewed for column/type conformance with the working-tree schema.

Each migration must use `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` semantics so re-running on partially migrated DBs is idempotent and does not fail on duplicate objects.

### Strategy B — Reconcile Prisma schema and application code to existing migration history

Strip the Organization models, new programme/resource/collection models, notification email fields, `RefreshToken`, `OperationalJobRun`, etc. from `schema.prisma` and application code so the schema matches the 40 committed migrations / 42 applied migrations.

**Why NOT recommended as primary:**
- Would delete intended domain models that application code already depends on (`project-notification.service` writes `category`/`dedupeKey`/`targetType`/`targetId`/`targetPath`/`emailStatus`; `job-runner.service` uses `operationalJobRun`; `operational-status.service` reads `notification.emailStatus`). Removing them would cause runtime failures and require reverting implemented features.
- Contradicts the explicit instruction: "If the current schema represents intended application functionality, do not recommend removing its domain models merely to make the migration diff empty."
- Would require reverting application code that is already written and (in parts) wired in.

**Strategy B could be a fallback only if the product decides to defer the multi-tenancy/programme features entirely**, which is not the current direction.

### Recommendation

**Adopt Strategy A.** It preserves intended functionality, is additive and low-risk locally (0 projects), and matches D-06A. Strategy B is rejected as the primary path.

### Changes requiring data backfills / staged constraints / special handling

- `emailStatus`: migration `20261105101807` makes it `NOT NULL DEFAULT 'NOT_APPLICABLE'`. Safe on existing 63 notification rows (default backfills automatically). Use enum type to match schema.
- `dedupeKey` unique index: safe on empty/63 rows; if any future duplicate `dedupeKey` values existed, index creation would fail — verify no duplicates before creating unique index (locally 63 rows, none with dedupeKey since column absent).
- `organizationId` on `Project`/`Contractor`/`Notification`/`AuditLog`: nullable, no backfill required locally (0 projects). In production cutover, Stage 2 ownership reconciliation required (D-06A): assign each project to an org via contractor/client, never guess, flag ambiguous as NULL.
- `ProjectProgramme.currentApprovedBaselineId` / `ProgrammeBaseline.revisionId`: adding nullable columns to existing tables is safe; `revisionId` unique index only matters once rows exist.
- No `NOT NULL` column without default is added to a non-empty table in a way that would fail locally (all tables empty except User/AuditLog/Notification, and those additions are nullable or defaulted).

---

## 7. Migration safety specifications

The eventual implementation will:

1. **Preserve existing development data:** All new columns nullable or defaulted; all new tables additive; no `DROP TABLE`, `DROP COLUMN`, `ALTER TYPE` (except enum `ADD VALUE IF NOT EXISTS` which is additive), no `DELETE/UPDATE` of existing rows. 694 users, 685 audit logs, 63 notifications preserved.
2. **Support clean database installation:** A fresh `prisma migrate deploy` against the ordered migration set produces a schema equivalent to `schema.prisma`. `prisma migrate diff` (schema vs migrations) must be empty after reconciliation.
3. **Handle existing databases with partial migration histories:** Every migration uses `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS` (or guard via information_schema), `CREATE INDEX IF NOT EXISTS`, `ALTER TYPE ... ADD VALUE IF NOT EXISTS`. Applying the full ordered set to a DB at any point in the 42-migration history converges without duplicate-object errors.
4. **Avoid duplicate tables or columns:** `IF NOT EXISTS` guards; unique indexes created conditionally; `dedupeKey` unique index only after confirming no duplicates.
5. **Handle nullable-to-required transitions safely:** None are proposed in this phase. All new `organizationId` columns are nullable. Any future `NOT NULL` transition requires: add nullable column → backfill → validate → alter to NOT NULL, with explicit approval.
6. **Handle FK creation and data backfills:** FKs added only to empty or nullable columns locally. Production FK backfill (assigning `organizationId` on existing projects) is a separate, explicitly-approved stage with reconciliation queue for ambiguous records.
7. **Avoid destructive changes without explicit approval:** No destructive migrations in this plan. Any future destructive change requires a separate review and explicit approval.
8. **No automatic migration at container startup:** Migrations are applied explicitly via `prisma migrate deploy` in a controlled deployment step, not on app startup. The app must not call `prisma migrate deploy` at boot.

---

## 8. Ordered migration implementation plan

Order matters because of FK dependencies (e.g. `ProjectOrganization`/`ProjectMembership`/`EmergencyAccessGrant` reference `Project` and `Organization`; `Notification` references `Project`/`Milestone`/`Evidence`/`Organization`; `ProgrammeRevision` references `ProgrammeBaseline`).

**Batch 1 — Tenancy core**
1. `add_organization_core`: `Organization` table, enums `OrgRole`, `MembershipStatus`, `InvitationStatus`, indexes, FK `Organization.ownerUserId → User`.
2. `add_organization_memberships`: `OrganizationMembership`, `OrganizationInvitation` tables + indexes.
3. `add_project_organization_id`: `Project.organizationId` (nullable) + FK + index; `Contractor.organizationId` (nullable) + FK + index; `Notification.organizationId` (nullable) + FK + index; `AuditLog.organizationId` (nullable) + index.
4. `add_project_participation`: `ProjectOrganization`, `ProjectMembership` (+ enum `ProjectParticipationRole`, `ProjectRole`), `EmergencyAccessGrant` (+ enum `EmergencyAccessStatus`).

**Batch 2 — Notification email tracking**
5. `extend_notifications_inbox` (reconciled): `Notification.category`, `dedupeKey` (unique), `targetType`, `targetId`, `targetPath`, `emailStatus` (`EmailStatus` enum, NOT NULL DEFAULT 'NOT_APPLICABLE'), `emailAttempts` (NOT NULL DEFAULT 0), `emailLastAttemptAt`, `emailDeliveredAt`, `emailProvider`, `emailError`; `NotificationType` enum additions via `ADD VALUE IF NOT EXISTS`; indexes.

**Batch 3 — Auth / jobs (raw-prisma dependencies)**
6. `add_refresh_tokens`: `RefreshToken` table.
7. `add_operational_job_runs`: `OperationalJobRun` table + enum `OperationalJobRunStatus` + payment safeguard indexes.

**Batch 4 — Programme foundation gap-fill**
8. `fix_programme_foundation_columns`: add `ProjectProgramme.currentApprovedBaselineId`, `ProgrammeBaseline.revisionId` (+ unique) to match schema (applied foundation migration omitted them).

**Batch 5 — Programme execution / activity**
9. `add_activity_execution_tracking`: `ActivityExecution`, `ActivityProgressUpdate`, `ActivityProgressEvidence`, `_ActivityExecutionToResourceAllocation`.

**Batch 6 — Collections**
10. `add_collection_domain`: `CollectionInstruction`, `CollectionEvent`.

**Batch 7 — Resource / workforce**
11. `add_resource_management`: `Equipment`, `Team`, `TeamMember`, `ResourceCalendar`, `ResourceHoliday`, `ResourceCalendarException`, `ResourceUnavailability`, `ResourceAllocation`.

**Batch 8 — Project expenses & programme revisions**
12. `add_project_expenses`: `ProjectExpense`.
13. `add_programme_revisions`: `ProgrammeRevision` + 6 child tables (+ enum `ProgrammeRevisionStatus`).

**Batch 9 — Remaining reviewed additive migrations**
14. `add_final_account`, `add_contract_administration`, `add_completion_handover_defects`, `add_project_report_snapshots`, `add_dlp_warranty_post_handover`, `add_site_operations`, `extend_procurement_delivery_receipt`, `add_project_communications`, `fix_worker_assignment_active_uniqueness`, `add_programme_activity_planning_fields`, `add_collection_event_signature_verified`, `make_collection_event_instruction_nullable`, `add_boq_activity_mapping_and_quantity_measurement`, `add_evidence_scan_fields`, `phase2b_revisions_additive` — apply only after review confirms each conforms to the working-tree schema; skip/replace any that conflict.

**Verification step (no DB change):** run `prisma migrate diff --from-migrations --to-schema-datamodel` (or equivalent) and confirm empty diff; run `prisma validate`.

---

## 9. Data preservation and rollback plan

**Preservation:**
- No `DROP`, `DELETE`, `UPDATE` of existing data. All additions nullable or defaulted.
- Dev DB rows preserved: 694 users, 685 audit logs, 63 notifications.
- `_prisma_migrations` history preserved (no rollbacks, no deletions).
- Git working tree, stash (`stash@{0}`), and all 267 working-tree entries preserved (no file deletions/overwrites, no commits).

**Rollback:**
- Because every migration is additive, rollback = drop the newly created tables/columns in reverse order **before** any application code depends on them and before Stage 4 enforcement (D-06A). Dropping new tables/columns restores pre-tenancy behavior.
- Once `organizationId` is enforced in code (Stage 4) or production data is backfilled, rollback becomes destructive and requires explicit approval and a data export/backup.
- Backup the dev DB (`pg_dump`) before applying any migration in implementation phase.

---

## 10. Affected application modules

| Module | File(s) | Dependency on discrepant structures |
|--------|---------|-------------------------------------|
| Notification repository | `backend/src/repositories/notification.repository.ts` | `recordEmailOutcome` writes `emailStatus`/`emailProvider`/`emailError`/`emailSentAt` (columns absent in DB → runtime failure when email sent). |
| Notification service | `backend/src/services/notification.service.ts` | Wraps `recordEmailOutcome` and `create`. |
| Project notification service | `backend/src/services/project-notification.service.ts` | Writes `category`, `dedupeKey`, `targetType`, `targetId`, `targetPath`, `emailStatus` via `as any` cast. |
| Operational status | `backend/src/services/ops/operational-status.service.ts:13-14` | Reads `notification.emailStatus` (column absent → runtime failure). |
| Job runner | `backend/src/services/ops/job-runner.service.ts` | Uses `(prisma as any).operationalJobRun` (table absent → runtime failure). |
| Auth / sessions | `backend/src/services/auth.service.ts`, `backend/src/utils/jwt.ts` | Intended `RefreshToken` use (table absent). |
| Tenant isolation / access | `backend/src/services/access.service.ts` | No org scope today; must be extended for `OrganizationMembership`/`ProjectMembership`. |
| All project-scoped services/controllers | `backend/src/services/*`, `backend/src/controllers/*`, `backend/src/routes/*` | Must add `project.organizationId == activeOrg` scoping once tenancy enabled. |
| Email service | `backend/src/services/notifications/email.service.ts` | Intended email attempt/delivery tracking (`emailAttempts`, `emailLastAttemptAt`, `emailDeliveredAt`). |
| Frontend notifications | `frontend/src/types/notifications.ts`, `frontend/src/services/api/*` | Consumes notification fields; may need `category`/`target*` fields. |

---

## 11. Explicit risks and decisions requiring approval

**Risks:**
1. Applying unapplied migrations (especially `extend_notifications_inbox`) to a DB where code does not yet enforce org could produce partially-working notification email tracking (create ignores extended fields; `recordEmailOutcome` fails silently via catch). Mitigation: apply migrations and code together, or keep email writes best-effort until code is updated.
2. Type mismatch: unapplied migration adds `emailStatus` as `TEXT`, schema uses `EmailStatus` enum. Reconciled migration must use the enum.
3. `dedupeKey` unique index creation fails if duplicate values exist; verify before creating (locally safe).
4. `_prisma_migrations` contains 2 untracked applied migrations (`add_programme_foundation`, `add_programme_startdate`) not in Git; a clean checkout + `prisma migrate deploy` would miss them unless the new reconciled migrations are `IF NOT EXISTS`-guarded (they are).
5. Migrations applied out of timestamp order; ordering dependencies must be respected in the implementation plan (Batch ordering above).
6. Prisma client must be regenerated against the working-tree schema before `tsc` passes (per D-06A risk #8).
7. Production cutover (not this DB, which has 0 projects) requires ownership reconciliation Stage 2 with manual resolution for ambiguous projects — explicit approval required before production enforcement.

**Decisions requiring explicit approval (no action in this phase):**
1. Approve Strategy A over Strategy B (recommend Strategy A).
2. Approve creating new additive migration files (none created yet in this phase).
3. Approve using `EmailStatus` enum type (not TEXT) for `notification.emailStatus` in the reconciled migration.
4. Approve applying migrations via explicit `prisma migrate deploy` step, not at container startup.
5. Approve production cutover backfill / enforcement stages (Stage 2–4 of D-06A) separately; not part of this dev-DB reconciliation.
6. Approve whether to commit the 24 untracked migration directories (some partially redundant with the new reconciled plan) — decision on migration file ownership left to implementation phase.

---

## 12. Compliance with Phase 3D.4A constraints

- `schema.prisma` not modified. ✓
- No migrations created or modified. ✓
- No `prisma db push` / `migrate reset` executed. ✓
- Dev database records untouched (read-only `SELECT` only). ✓
- Migration history not altered. ✓
- No files deleted or overwritten. ✓
- No commit or push. ✓
- Git stash `stash@{0}` untouched. ✓
- All existing Git working-tree entries preserved. ✓

**Deliverable complete.** This document is the reconciliation plan. Implementation (migration files, code changes, DB application) is a separate phase requiring explicit approval.
