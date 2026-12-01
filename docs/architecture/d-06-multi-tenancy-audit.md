# D-06 Multi-Tenancy Architecture Audit

**Repository:** `/home/abduli/Desktop/contractorproof`
**Status:** Assessment and migration-planning only. No code, schema, migration, or database changes were made.
**Review basis:** Read-only inspection of `backend/prisma/schema.prisma`, all backend `src/` modules, routes, controllers, services, repositories, middleware, frontend `src/`, migrations, and a read-only connection to the local Postgres DB (port 5433).

---

## 1. Existing Architecture Findings

### 1.1 No organization / multi-tenancy concept exists
A repository-wide search for `organization`, `organisation`, `tenant`, `orgId`, `organizationId` returned **zero hits** in `backend/src`, `frontend/src`, and `prisma/migrations`. The platform is currently single-tenant / project-scoped only.

### 1.2 Core identity model (from `schema.prisma`)
- `User`: `id, email, passwordHash, fullName, role, createdAt, updatedAt`. **No organization field.** Role enum: `CONTRACTOR, CLIENT, CONSULTANT_ENGINEER, PROCUREMENT_OFFICER, AUDITOR, ADMIN`.
- `Contractor`: `userId @unique`, links 1:1 to a `User` with role `CONTRACTOR`.
- `Project`: `contractorId` (required, -> Contractor) + optional `clientId` (-> User). **No organization field.**
- Every project-related model references `projectId` directly (Milestone, Evidence, Contract, ContractVariation, Boq, PaymentInstruction, JournalEntry, LedgerEntry, WorkTask, Attendance, Document, Notification, etc.). None reference an organization.

### 1.3 Authentication and current request context
- `src/middleware/authenticate.ts`: verifies JWT, loads `User`, sets `req.user = { id, email, fullName, role }`. **No organization context is captured.**
- `src/middleware/authorize.ts`: role-based allowlist only (`authorize(...roles)`), no project or org ownership check.
- `src/authz/permissions.ts`: `PERMISSIONS` matrix maps permission -> allowed roles only. No org-scoped permissions.

### 1.4 Authorization pattern (project-scoped, role-based, no org)
`src/services/access.service.ts` provides the canonical checks:
- `projectListWhere(actor)`: ADMIN/AUDITOR/PROCUREMENT_OFFICER -> `{}` (all projects); CONTRACTOR -> projects whose `Contractor.userId === actor.id`; CLIENT -> `clientId === actor.id`; else empty set.
- `evidenceListWhere`, `attestationListWhere`, `disputeListWhere`, `correctionListWhere`: scope through `Milestone.Project` using `projectListWhere`.
- `contractListWhere`: ADMIN all; CLIENT `clientId`; CONTRACTOR `Contractor.userId`.
- `assertCanReadProject` / `assertCanWriteProject` / `assertCanManageProject`: load project by ID, then check client/contractor ownership or privileged role.

All of the above is **role + direct project relationship only**. There is no organization boundary, so a user who can reach a project ID can potentially reach it regardless of which "company" they belong to once orgs are introduced.

### 1.5 Notable enforcement gaps observed (pre-org)
- `payments.routes.ts`: `POST /:paymentId/approve`, `/:paymentId/transaction`, `/:paymentId/submit` are role-authorized (`CLIENT`/`ADMIN`) but the controller passes `paymentId` straight to the service with **no visible ownership re-check in the controller**; reliance is on the service layer (verify in implementation).
- `public.routes.ts`: `POST /api/v1/public/verify` is **unauthenticated** (rate-limited only). `VerificationService.comparePublic` resolves any `evidenceId`/`evidenceVersionId` by ID with **no access check**. The public view exposes only status/meaning/txHash/blockNumber (no file content), but the existence and verification state of any evidence version is readable by anyone who knows the ID — a cross-tenant information leak once orgs exist.
- `src/services/ops/job-runner.service.ts`: uses raw `prisma`, references `operationalJobRun` (a table **not present** in `schema.prisma`), and has **no tenant context**. Background jobs cannot currently be scoped to an organization.
- `src/controllers/paymentWebhook.controller.ts`: webhook is signature-verified but carries no tenant context; reconciliation operates on provider events without org scoping.
- `projectService.getById` returns a project by ID with **no access check** inside the service; enforcement is delegated to each controller (easy to miss when adding new endpoints).

### 1.6 Measured existing data (read-only DB counts)
| Table | Rows |
|---|---|
| `User` | 694 |
| `AuditLog` | 685 |
| `Notification` | 63 |
| `Project` | 0 |
| `Contractor` | 0 |
| `Milestone`, `Evidence`, `Contract`, `PaymentInstruction`, `Boq`, `Dispute`, `Correction`, `PaymentApproval`, `ProjectInvitation`, `EvidenceVersion`, `ContractVariation` | 0 |
| `RefreshToken` | 0 (or absent) |

`User.role` distribution: `CONTRACTOR` 344, `CLIENT` 334, `AUDITOR` 16, `ADMIN` 0. There are **no existing projects**, so no existing project data must be reassigned to organizations, but there **are 694 existing users** (and 685 audit logs / 63 notifications tied to users) that must be given an organization context or be explicitly left as system/global.

### 1.7 File storage
`src/services/storage/` (`LocalFilesystemStorageService`, `StorageService`) stores by `storageKey`/`storageReference`. Evidence download (`getEvidenceFile`) is scoped via `evidenceListWhere` (project access), but there is no org-scoped file access check independent of knowing the evidence ID.

### 1.8 Other modules reviewed (all project-scoped, no org)
BOQ (`boq.*`), programme (`services/programme/*`), contracts (`contract.*`), variations (`ContractVariation`, `BoqVariation`), payments (`PaymentInstruction`, `PaymentApproval`, `PaymentTransaction`, `PaymentAllocation`), procurement (`ProcurementRequest`, `ProcurementRecord`, `ProcurementLink`, `ProcurementObservation`, `ProcurementQuotation`, `ProcurementPurchase`, `ProcurementDelivery`), workforce (`Worker`, `WorkerAssignment`, `Attendance`, `WorkTask`), evidence (`Evidence`, `EvidenceVersion`), notifications, disputes, corrections, attestations, verification, funding/journal/ledger, resource, site-operations, completion-handover, final-account, contract-admin, action-centre, reporting, collections, blockchain, NEST/OBP/AzamPay integrations. Every one is reachable through `projectId` or direct IDs; none carry an organization.

---

## 2. Complete Tenant-Sensitive Model Inventory

Classification:
- **A. Organization-owned** — rows that belong directly to an organization (to be introduced).
- **B. Project-owned (inherit org via project)** — rows reachable only through a Project that belongs to an org.
- **C. User-owned (needs explicit org context)** — rows tied to a User who may belong to multiple orgs.
- **D. Global/system (controlled cross-org access)** — rows intentionally shared or admin-only.

| Model | Class | Org ownership enforcement |
|---|---|---|
| `Organization` | A | Primary tenant root. `id`, `name`, `slug`, `ownerUserId`, settings, `createdAt`. |
| `OrganizationMembership` | A | Links `userId` + `organizationId` + `role` (owner/admin/PM/member) + status. Enforces which org a user acts in. |
| `OrganizationInvitation` | A | Pending membership invites, token-based, org-scoped. |
| `OrganizationSettings` / subscription | A | Org-level config, plan, billing owner. |
| `User` | C | Identity, may have many memberships. Active org is session/request context, not a column on User. |
| `Contractor` | C | Tied to a User (1:1). Must be associated with an org (the contractor's firm). A contractor record should not be usable across orgs without an explicit link. |
| `Project` | B (root) | Add `organizationId`. All project access derives from org membership + project role. |
| `Milestone`, `Evidence`, `EvidenceVersion` | B | Via `projectId` -> Project -> organizationId. Evidence file download must re-check org at download time. |
| `Contract`, `ContractVersion`, `ContractDecision`, `ContractVariation` | B | Via `projectId`. Contractor/client parties must be members of the project's org. |
| `Boq`, `BoqSection`, `BoqItem`, `BoqAdjustment`, `BoqRevision`, `BoqApproval`, `BoqTemplate`, `BoqVariation` | B | Via `projectId` (BoqTemplate is reusable/template — treat as org-owned or global with explicit sharing). |
| `PaymentInstruction`, `PaymentApproval`, `PaymentTransaction`, `PaymentAllocation`, `PaymentAgreement`, `PaymentAgreementVersion`, `PaymentReconciliation`, `PaymentReversal`, `PaymentAttempt` | B | Via `projectId`/`milestoneId` -> Project -> org. Payment parties (client/contractor) must be in the project's org. |
| `JournalEntry`, `LedgerEntry`, `Account` | B / D | Journal/Ledger via `projectId` (B). `Account` may be org-owned or global chart-of-accounts (D) — decide; funding accounts likely org-owned. |
| `ProjectFunding`, `ProjectDeposit` | B | Via `projectId`. |
| `Notification` | C / B | `recipientUserId` + optional `projectId`. Scoped to recipient's active org membership; project-linked notifications inherit project org. |
| `AuditLog` | C / D | `userId` + `entityType/entityId`. Retain for system audit; org-scoped queries filter by actor's org or by entity's org. Admin/audit cross-org read requires explicit system-admin role. |
| `BlockchainEvent` | B | Via `projectId`. |
| `Attestation`, `Verification` | B | Via `evidenceId`/`evidenceVersionId` -> project. Public verification must not expose cross-org data beyond the approved match/mismatch result. |
| `Dispute`, `DisputeHold`, `DisputeResolution`, `Correction`, `CorrectionResolution` | B | Via `milestoneId`/`projectId`. |
| `Worker`, `WorkerAssignment`, `Attendance`, `WorkTask` | B | Via `contractorId`/`projectId` -> org. |
| `ProcurementRequest`, `ProcurementRequestItem`, `ProcurementQuotation`, `ProcurementPurchase`, `ProcurementDelivery` | B | Via `projectId`. |
| `ProcurementRecord`, `ProcurementObservation`, `ProcurementLink` | D / C | Procurement records may be external/public (NEST OCDS) — treat as global reference data (D) with org-controlled linking; `ProcurementLink` ties a contractor to a record within an org context. |
| `Document` | B | Via `projectId`/`boqId`/`contractorId`; must resolve to a single org and enforce at download. |
| `RefreshToken`, `Account`, `CrbVerification`, `ContractorBeneficiary`, `BeneficiaryVerification`, `BeneficiaryAccountChange` | C / D | User- or contractor-scoped; enforce via owner's org membership. |

**Indirect access paths that must be closed:**
- Evidence / file download: org check at download, not just "know the evidenceId".
- BOQ items and payment records: any `boqId`/`paymentId` lookup must verify the underlying project's org == actor's active org.
- Variations and contracts: `contractId`/`variationId` lookups must verify project org.
- Procurement and supplier records: contractor-procurement links must be org-scoped.
- Project reports and exports: report queries must add `organizationId` to every project-scoped WHERE.
- Public links and verification tokens: public verify must return only the explicitly approved fingerprint result; no evidence metadata, no cross-org enumeration.
- Notifications and audit history: scoped to recipient's/actor's org membership; no cross-org leakage.
- Webhooks and background jobs: carry `organizationId`; jobs scoped to the org that enqueued them.

---

## 3. Proposed Organization and Membership Schema

Additive Prisma models (no changes to existing models in this phase — additions only):

```prisma
model Organization {
  id            String   @id @default(uuid())
  name          String
  slug          String   @unique
  ownerUserId   String
  settings      Json?    @default("{}")
  isActive      Boolean  @default(true)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  Owner         User     @relation(fields: [ownerUserId], references: [id])
  Memberships   OrganizationMembership[]
  Projects      Project[]
  Invitations   OrganizationInvitation[]
  AuditLog      AuditLog[]

  @@index([slug])
  @@index([ownerUserId])
  @@index([isActive])
}

model OrganizationMembership {
  id             String   @id @default(uuid())
  organizationId String
  userId         String
  role           OrgRole  @default(MEMBER)
  status         MembershipStatus @default(ACTIVE)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
  Organization   Organization @relation(fields: [organizationId], references: [id])
  User           User       @relation(fields: [userId], references: [id])

  @@unique([organizationId, userId])
  @@index([organizationId])
  @@index([userId])
  @@index([status])
}

model OrganizationInvitation {
  id             String   @id @default(uuid())
  organizationId String
  email          String
  tokenHash      String   @unique
  invitedByUserId String
  role           OrgRole
  status         InvitationStatus @default(PENDING)
  expiresAt      DateTime
  acceptedAt     DateTime?
  Organization   Organization @relation(fields: [organizationId], references: [id])
  User           User       @relation(fields: [invitedByUserId], references: [id])

  @@index([organizationId])
  @@index([tokenHash])
  @@index([status])
}

model OrganizationSettings {
  id                String   @id @default(uuid())
  organizationId    String   @unique
  subscriptionTier  String   @default("STARTER")
  subscriptionOwner String?  // billing contact userId
  settings          Json?    @default("{}")
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt
  Organization      Organization @relation(fields: [organizationId], references: [id])
}

enum OrgRole { OWNER ADMIN PROJECT_MANAGER MEMBER }
enum MembershipStatus { ACTIVE PENDING REMOVED }
enum InvitationStatus { PENDING ACCEPTED REJECTED EXPIRED CANCELLED }
```

**Project change (additive):** add `organizationId String` to `Project` with index + relation to `Organization`. Existing projects have none (DB has 0 projects), so backfill is trivial; in a production cutover each project is assigned to exactly one org.

**Existing role system preserved:** `User.role` (CONTRACTOR/CLIENT/...) remains for project-level RBAC; `OrganizationMembership.role` (OWNER/ADMIN/PROJECT_MANAGER/MEMBER) is the org-level layer. They compose: org role governs org membership/project creation; `User.role` governs what they can do within a project.

---

## 4. Recommended Tenant Authorization Architecture

### 4.1 Active organization resolution
- On login / org switch, the client presents an `organizationId` (or a session cookie/header `X-Organization-Id`).
- Middleware `resolveOrganization` verifies the authenticated user has an **ACTIVE** `OrganizationMembership` for that org and attaches `req.tenant = { organizationId, membershipRole, user }`.
- If no org is supplied, default to the user's single active membership if they belong to exactly one; otherwise require explicit selection (400/409). **Never infer org from a client-supplied ID without verifying membership.**

### 4.2 Project access verifies organization membership
Every project-scoped endpoint:
1. Authenticate user -> `req.user`.
2. Resolve active org -> `req.tenant.organizationId`.
3. Load project by ID; reject 404 if missing **or** `project.organizationId !== req.tenant.organizationId`.
4. Then apply existing project RBAC (client/contractor/privileged role) using `User.role`.
This makes org the outer boundary and project role the inner boundary — neither alone is sufficient.

### 4.3 Every database query is scoped
- Repository/list functions accept an `organizationId` and append `organizationId` (or the transitive `Project.organizationId` / `Milestone.Project.organizationId`) to every WHERE clause.
- Introduce a `tenantWhere(actor, orgId)` helper producing the base org-scoped clause, reused by `projectListWhere`, `evidenceListWhere`, `contractListWhere`, etc.
- Nested includes (e.g. `Evidence -> Milestone -> Project`) must be filtered by org so related records from another org cannot be reached through relation traversal. Prisma relation filters must include the org constraint.
- Reject 404 (not 403) for cross-org ID lookups to avoid enumerating other orgs' IDs.

### 4.4 Nested relationships cannot bypass tenant restrictions
- No `findUnique` on a child table (Evidence, PaymentInstruction, Contract, Boq, etc.) by ID alone. Always load through the parent chain with org constraints: `Evidence` where `id` AND `Milestone.Project.organizationId = orgId`.
- `getById` service methods must be given an org context and enforce it; controllers must not bypass.

### 4.5 Unauthorized cross-tenant access is rejected
- Cross-org read/write -> 404 (ID not found in this org) or 403 for authenticated-but-not-member.
- A user belonging to two orgs can only act within the **currently active** org context; membership in org B does not grant access to org A's data while org A is active.
- Removing/deactivating an `OrganizationMembership` immediately invalidates that org context for subsequent requests (membership checked on every request, not cached long-term).

### 4.6 Organization context propagation to jobs, notifications, webhooks
- Background jobs (`runDurableJob`, job-runner) must record `organizationId` on the job run and enforce it inside `fn`; jobs enqueued on behalf of an org run only within that org.
- Notifications: `recipientUserId` + `organizationId`; list/mark-as-read scoped to recipient's membership in the notification's org.
- Webhooks: reconcile by provider event must map the payment/instruction to its project/org and only apply mutations if the webhook payload's org context matches (or the webhook is a system-level admin operation with explicit authorization).

### 4.7 File access checked independently of file ID
- Evidence/document download: resolve `storageKey` via the evidence/document record, but only after verifying `organizationId` == actor's active org through the full ownership chain (file -> evidence -> milestone -> project -> org).
- Never serve a file from `storageKey` alone without the org re-check.

### 4.8 Public verification endpoints
- `POST /public/verify` remains unauthenticated but returns **only**: status (MATCH/MISMATCH/PENDING/UNAVAILABLE), meaning, and (if confirmed) transactionHash/blockNumber.
- It must **not** return evidence fileName, uploader, project name, org name, or any PII, and must not allow enumeration across orgs. It resolves by `evidenceVersionId`/`evidenceId` and returns the fingerprint comparison only — no org data is revealed.

---

## 5. Endpoint and Service Impact Inventory

Routes/controllers requiring org-scope enforcement (from `routes/index.ts` and individual route files):

**Auth & identity:** `POST /auth/*` — issue session with optional default org; add org-switch endpoint.
**Projects:** `GET/POST /projects`, `GET /projects/:id`, milestone/nested routes — add `organizationId` to list where, enforce `project.organizationId == org` on get/write.
**Evidence:** `GET/POST /evidence`, `GET /evidence/:id/file` — scope by org through milestone->project; download re-checks org.
**Contracts:** `GET/POST /contracts/*` — enforce contract's project org; `getContract` already scope-checks via `matchesContractScope` but must add org.
**Payments:** `GET/POST /payments/*` — `getPayment`/`listPayments` already check client/contractor; add `project.organizationId == org`. `approve`/`transaction`/`submit` must re-verify ownership + org (potential IDOR today).
**BOQ:** `GET/POST /boq/*` — scope `boq.projectId` org.
**Variations:** `GET/POST /variations/*` — scope `variation.projectId` org.
**Procurement:** `/procurement`, `/procurement-requests` — org-scope contractor links and project requests.
**Workforce:** `/workforce` — org-scope workers/assignments/tasks by project/contractor org.
**Notifications:** `/notifications` — scope by recipient membership + notification org.
**Invitations:** `/invitations`, `/public/invitations` — org-scoped project/org invitations.
**Public:** `/public/verify` — fingerprint-only result, no org data.
**Reporting:** `/reporting` — add `organizationId` to all project aggregates.
**AuditLog:** `/audit` — org-scoped or system-admin only.
**Webhooks:** `/payments/webhook` — map to org, authorize mutation.
**Jobs:** internal — org-scoped job runs.

Services to update: `project.service`, `evidence.service`, `contract.service`, `payment.service`, `boq.service`, `variation.service`, `workforce.service`, `procurement.service`, `notification.service`, `reporting/report.service`, `access.service` (add org to all `*ListWhere` and `assert*` helpers), `job-runner.service`.

---

## 6. Existing-Data Migration and Backfill Strategy

Measured state: **694 users, 0 projects, 0 project-related rows, 63 notifications, 685 audit logs.** No ADMIN users exist in the DB.

### Recommended migration (backward-compatible, additive)
1. **Create organizations:** Since there are no projects, organizations are not derived from existing project data. Each existing user must be offered/assigned a default organization. Do **not** invent an owner when evidence is insufficient.
2. **Default organization per user:** For each of the 694 users, create a personal default organization named after the user (e.g., "<fullName>'s organization") with the user as OWNER and an ACTIVE membership. This is safe, non-destructive, and gives every user an org context without exposing them to others' data.
   - Risk: creates 694 single-user orgs. Acceptable for cutover; users can later join real orgs via invitations.
   - Alternative: one "system" org and add all users as members — **not recommended** because it would let all users see each other's project data once projects exist.
3. **Users with multiple projects:** N/A today (0 projects). In production cutover, a user accessing multiple projects becomes a member of each project's organization (multiple memberships), with an explicit active-org switch.
4. **Orphaned / ambiguous records:** With 0 project rows there are none. In production, any `Project` without a clear owner/contractor must be flagged for manual resolution — do **not** auto-assign to an org.
5. **Notifications (63) and AuditLogs (685):** Tie to the user's default organization so they remain visible under the user's org context. Audit logs retained as system records; org-scoped views filter by actor/org.
6. **No data is deleted, duplicated, or exposed:** Migration only adds Organization/Membership rows and a `organizationId` default on users; existing tables are not altered in this phase (schema change deferred to implementation phase). Existing project data (none) would be backfilled by assigning each project to its contractor's/client's organization with manual review for ambiguous cases.

**Records requiring manual resolution (production cutover, not this DB):** any project with `clientId` null and no clear contractor; any contractor not linked to an active user; any evidence/milestone whose project ownership is ambiguous.

---

## 7. Security Risks and Mitigation Measures

| Risk | Mitigation |
|---|---|
| Cross-org access via guessed IDs (IDOR) | Enforce `project.organizationId == activeOrg` on every ID lookup; return 404 for cross-org IDs. |
| Bypassing org via service-layer `getById` | Centralize org enforcement in repositories/services; controllers must not skip it. |
| Multi-org user retaining previous org's data | Resolve active org per request from membership; no long-lived org context in token; membership removal immediately revokes. |
| File download from storageKey alone | Re-check org through file->evidence->project chain before serving bytes. |
| Public verify leaking cross-org evidence | Return only fingerprint result + proof anchor; no metadata, no enumeration. |
| Background jobs crossing org boundaries | Record `organizationId` on job runs; scope job execution to that org. |
| Webhook mutating payments without org | Map webhook event to instruction->project->org; reject if context mismatches. |
| Privileged roles (ADMIN/AUDITOR) seeing all orgs | Explicitly scoped system-admin role for cross-org audit; regular privileged roles remain org-bound. |
| Stale cached membership | Check `OrganizationMembership.status === ACTIVE` on every authenticated request. |

---

## 8. Ordered Implementation Phases

**Phase 0 — Schema (no data migration yet):** Add `Organization`, `OrganizationMembership`, `OrganizationInvitation`, `OrganizationSettings`, `OrgRole`/`MembershipStatus` enums; add `organizationId` to `Project`. Generate Prisma client. (No existing rows to backfill since 0 projects.)

**Phase 1 — Tenant context middleware:** `resolveOrganization`; attach `req.tenant`; org-switch endpoint; authenticate returns user's memberships.

**Phase 2 — Authorization layer:** Update `access.service.ts` (`projectListWhere`, `evidenceListWhere`, `contractListWhere`, all `assert*` helpers) to require org; add `tenantWhere` helper. Route-level org enforcement on all project-scoped endpoints.

**Phase 3 — Service & controller enforcement:** Add org checks to project, evidence, contract, payment, BOQ, variation, workforce, procurement, notification, reporting services. Fix `getById` bypasses and payment approve/transaction/submit IDOR.

**Phase 4 — File, public, jobs, webhooks:** Org-scoped file download; public verify fingerprint-only; job-runner org context; webhook org validation.

**Phase 5 — Migration & backfill:** Create default org per existing user; link notifications/auditlogs; manual-resolution flags for ambiguous records (none in current DB).

**Phase 6 — Testing & acceptance:** Run tenant-isolation test suite (Section 9); production acceptance sign-off.

---

## 9. Test Plan and Production Acceptance Criteria

### Negative tests (required)
- Org A user cannot GET Org B's project (404).
- Org A user cannot GET/download Org B's evidence or file (404).
- Org A user cannot read/write Org B's BOQ, payments, variations, contracts (404/403).
- Changing `projectId`/`paymentId`/`contractId`/`evidenceId` in requests cannot bypass tenant checks.
- A user in two orgs accessing Org B's data while Org A is active -> denied.
- After membership removal, immediate loss of access to that org's data.
- Background job from Org A cannot read/write Org B's records.
- Public verify returns no org/metadata and cannot enumerate evidence across orgs.
- Non-member / unauthenticated -> 401/403, never 200 with data.

### Positive tests
- Org members can create/read/update projects within their org.
- Active-org switching grants access only to the selected org's data.
- Project-level RBAC (client/contractor/privileged) still works within an org.
- System administrator retains explicitly authorized cross-org audit access.

### Production acceptance criteria
1. Every project-scoped query includes an organization constraint (verified by code review + test).
2. No endpoint returns another org's data for any valid ID (negative test suite passes).
3. File download requires org verification through the full ownership chain.
4. Membership removal revokes access within one request cycle.
5. Public verify exposes only match/mismatch + proof anchor.
6. Existing project-level RBAC preserved; no regression in current functionality.
7. Migration is idempotent and does not delete/duplicate/expose existing data.

---

## 10. Exact Files Inspected and Uncertainties

### Files inspected
**Schema/config:** `backend/prisma/schema.prisma`, `backend/.env.example`, `backend/package.json`, `docker-compose.yml`.
**Auth/authz/middleware:** `backend/src/middleware/authenticate.ts`, `backend/src/middleware/authorize.ts`, `backend/src/authz/index.ts`, `backend/src/authz/permissions.ts`, `backend/src/services/access.service.ts`, `backend/src/types/express.d.ts` (via references), `backend/src/utils/jwt.ts`.
**Routes (all):** `backend/src/routes/index.ts` and all `backend/src/routes/*.ts` (payments, evidence, contracts, public, boq, variations, procurement, workforce, notifications, invitations, projects, milestones, reporting, etc.).
**Controllers:** `projects`, `evidence`, `publicVerify`, `payments`, `paymentWebhook`, `contracts`, `variations`, `boq`, `procurement`, `workforce`, `notifications`, `reporting`, `auth`.
**Services:** `project.service`, `access.service`, `contract.service`, `payment.service`, `evidence.service` + `verification.service`, `notification.service`, `reporting/report.service` + `report.access`, `ops/job-runner.service`, `workflowNotification.service`, `storage/*`, `scanner/*`.
**Repositories:** `evidence.repository`, `contract.repository`, `project.repository`, `notification.repository`, `prisma`.
**Frontend:** `frontend/src` (grep for organization/tenant — none), `frontend/vite.config.ts`, `frontend/index.html`.
**Migrations:** `backend/prisma/migrations/` (listed; no org references).

### Uncertainties / items to confirm before implementation
1. `operationalJobRun` table referenced by `job-runner.service.ts` is **not defined in `schema.prisma`** — confirm whether it exists in the target DB or is a latent gap.
2. `payments.routes.ts`: `approvePayment`/`createTransaction`/`submitPayment` delegate to service functions with `paymentId`; confirm `payment.service.ts` enforces client/contractor ownership + org (potential IDOR today).
3. Whether the production cutover DB actually has project data (local DB has 0 projects) — migration plan must handle real project backfill differently.
4. Frontend currently has no organization picker / org context; the org-switch UI and `X-Organization-Id` header contract must be designed.
5. `Account` model (chart of accounts / funding accounts): decide org-owned vs global; not yet classified definitively.
6. No ADMIN users exist locally; confirm production admin bootstrap process for the new system-admin / cross-org audit role.

---

**Conclusion:** MjengoSmart currently has **no multi-tenancy**. The project-scoped, role-based authorization (`access.service.ts`) is a sound foundation to extend with an organization layer. Because the local DB has **0 projects**, introducing `Organization`/`OrganizationMembership` and `Project.organizationId` is additive and low-risk; the main migration work is assigning a default organization to each of the 694 existing users. D-06 implementation must not begin until this audit is reviewed.
