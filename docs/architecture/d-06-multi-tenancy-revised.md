# D-06 Multi-Company Architecture — Revised Design (Read-Only Assessment)

**Repository:** `/home/abduli/Desktop/contractorproof`
**Status:** Assessment and design only. No code, schema, migration, or database changes were made.
**Basis:** Read-only inspection of `backend/prisma/schema.prisma`, all backend `src/` modules, routes, controllers, services, repositories, middleware, and a read-only connection to the local Postgres DB (694 users, 0 projects).

---

## 1. Revised Entity-Relationship Design

The single-organization-per-project model is insufficient. Construction workflows involve a client organization, a contractor organization, and a consultant organization collaborating on the same project while remaining legally separate companies.

### Core entities

```
Organization (company/workspace)
  └─ OrganizationMembership (user ↔ organization, org role, status)
       └─ User (global identity; may belong to many orgs)

Organization (owner) ──┬─ Project (owned & administered by one organization)
                        │
                        ├─ ProjectOrganization (orgs formally participating:
                        │   client / contractor / consultant on this project)
                        │
                        └─ ProjectMembership (individual users on this project:
                             project-specific role + permissions)

Project ──► Milestone ──► Evidence/Verification/Attestation/Correction/Dispute
Project ──► Contract/ContractVariation
Project ──► Boq (→ BoqItem/Section/Revision/Approval/Variation)
Project ──► PaymentInstruction/Transaction/Allocation/Agreement
Project ──► ProcurementRequest (→ Quotation/Purchase/Delivery)
Project ──► Worker/WorkerAssignment/Attendance/WorkTask
Project ──► JournalEntry/LedgerEntry
Project ──► Notification
Project ──► Document
```

### Relationship rules

- A `Project` has exactly one **owning organization** (`organizationId`) that created and administers it.
- Zero or more **participating organizations** are recorded via `ProjectOrganization`, each with a participation role (CLIENT / CONTRACTOR / CONSULTANT / ...).
- Individual access is via `ProjectMembership`: a user who is a member of a participating organization can be granted project-specific roles/permissions. Organization membership is a prerequisite but **not sufficient** for project access.
- Every project-related record inherits organization ownership transitively through `Project.organizationId` (or through `ProjectOrganization.organizationId` for org-level project participants).

---

## 2. Recommended Prisma Model Definitions (Additive)

No existing models are modified in this phase. New models only.

```prisma
model Organization {
  id            String   @id @default(uuid())
  name          String
  slug          String   @unique
  legalName     String?
  registrationNumber String?  // e.g. CRB / business registration
  ownerUserId   String
  settings      Json?    @default("{}")
  isActive      Boolean  @default(true)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  Owner         User     @relation(fields: [ownerUserId], references: [id])
  Memberships   OrganizationMembership[]
  Projects      Project[]            // owned projects
  Participations ProjectOrganization[]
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
  role           OrgRole  @default(MEMBER)      // OWNER | ADMIN | PROJECT_MANAGER | MEMBER
  status         MembershipStatus @default(ACTIVE) // ACTIVE | PENDING | REMOVED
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

model ProjectOrganization {
  id                  String   @id @default(uuid())
  projectId           String
  organizationId      String
  participationRole   ProjectParticipationRole // CLIENT | CONTRACTOR | CONSULTANT | ...
  joinedAt            DateTime @default(now())
  Project             Project  @relation(fields: [projectId], references: [id])
  Organization        Organization @relation(fields: [organizationId], references: [id])

  @@unique([projectId, organizationId])
  @@index([projectId])
  @@index([organizationId])
}

model ProjectMembership {
  id                  String   @id @default(uuid())
  projectId           String
  userId              String
  role                ProjectRole @default(MEMBER)   // project-specific
  permissions         Json?    @default("[]")      // project-specific permission overrides
  invitedByUserId     String?
  joinedAt            DateTime @default(now())
  leftAt              DateTime?
  Project             Project  @relation(fields: [projectId], references: [id])
  User                User     @relation(fields: [userId], references: [id])

  @@unique([projectId, userId])
  @@index([projectId])
  @@index([userId])
}

model Project {
  id                    String                 @id @default(uuid())
  organizationId        String                 // owning organization (NEW)
  name                  String
  ... (existing fields unchanged) ...
  Organization          Organization @relation(fields: [organizationId], references: [id])
  ParticipatingOrgs     ProjectOrganization[]
  Memberships           ProjectMembership[]
  ... (existing relations unchanged) ...

  @@index([organizationId])
  @@index([contractorId])
  @@index([clientId])
}

enum OrgRole { OWNER ADMIN PROJECT_MANAGER MEMBER }
enum MembershipStatus { ACTIVE PENDING REMOVED }
enum InvitationStatus { PENDING ACCEPTED REJECTED EXPIRED CANCELLED }
enum ProjectParticipationRole { CLIENT CONTRACTOR CONSULTANT ENGINEER AUDITOR }
enum ProjectRole { OWNER ADMIN PROJECT_MANAGER MEMBER VIEWER }
```

**Project change (additive only):** add `organizationId String` + relation + index to `Project`. Existing projects (0 in inspected DB) are backfilled in migration.

---

## 3. Organization and Project Membership Lifecycle

### Organization lifecycle
1. A registered user creates an organization → becomes `OWNER`; an `OrganizationMembership(ACTIVE, OWNER)` row is created.
2. Organization admins invite users by email → `OrganizationInvitation(PENDING)` with a single-use token.
3. Invitee accepts → `OrganizationMembership(ACTIVE, invited role)`; invitation marked ACCEPTED.
4. Removal/deactivation → `OrganizationMembership.status = REMOVED` (or `leftAt`). Access is revoked on the next request because membership is re-verified per request.

### Project lifecycle (multi-company)
1. Owning organization creates a `Project` with `organizationId` = owner's org.
2. Owner adds participating organizations via `ProjectOrganization` (client, contractor, consultant) — this formally records inter-company collaboration without merging organizations.
3. Owner (or org admin) grants individual users `ProjectMembership` with a project-specific role. The user must be an ACTIVE member of one of the project's participating organizations.
4. Project access is revoked by setting `ProjectMembership.leftAt` or removing the user's organization membership.

**Key principle:** Membership in an organization does **not** grant access to every project owned by that organization. Project access requires an explicit `ProjectMembership` (or an organization-level role such as org ADMIN that is explicitly delegated project access). This prevents a user at company A from reading company A's other projects merely by virtue of employment.

### External project participants
External users (not employees of any participating org) receive access via:
- An `OrganizationInvitation` to join a participating organization (if they should belong to a company), then a `ProjectMembership`; or
- A direct `ProjectMembership` with a time-bound role if the platform supports org-less collaborators (recommend requiring organization membership for auditability).

Revocation: remove `ProjectMembership` (set `leftAt`) and/or deactivate the user's `OrganizationMembership`. Both are checked on every request, so revocation is immediate.

---

## 4. Authorization and Tenant-Context Design

### 4.1 Tenant context resolution (per request, never trusted from client)
1. Authenticate → `req.user` (existing JWT flow).
2. Resolve active organization:
   - Client supplies `X-Organization-Id` header (or session org).
   - Middleware verifies the user has an **ACTIVE** `OrganizationMembership` for that org.
   - If omitted and the user belongs to exactly one active org, default to it; otherwise require explicit selection (400/409).
   - Attach `req.tenant = { organizationId, orgRole, user }`.
3. The organization ID is **never** accepted as a bare filter from the client without membership verification.

### 4.2 Project access verifies organization membership
For every project-scoped endpoint:
1. Authenticate + resolve active org (`req.tenant.organizationId`).
2. Load the project by ID; reject 404 if missing **or** `project.organizationId !== req.tenant.organizationId` (for owner-scoped operations) — or verify the project's `ProjectOrganization` includes the actor's org for participant-scoped operations.
3. Then check `ProjectMembership` (or delegated org role) for the specific project action.
4. Apply existing project RBAC (`User.role`) as the inner boundary.

**Org is the outer boundary; project role is the inner boundary. Neither alone is sufficient.**

### 4.3 Query scoping
Introduce a `tenantWhere(actor, orgId)` helper producing the base org-scoped clause. All list endpoints append `organizationId` (or transitive `Project.organizationId` / `Milestone.Project.organizationId`) to every WHERE clause. `findUnique`/`findFirst` on a child table by ID alone is forbidden; always load through the parent chain with org constraints:
- `Evidence` where `id` AND `Milestone.Project.organizationId = orgId`
- `PaymentInstruction` where `id` AND `project.organizationId = orgId`

Nested includes must include the org constraint so related records from another organization cannot be reached through relation traversal.

### 4.4 Cross-tenant rejection
- Cross-org ID lookup → 404 (not 403) to avoid ID enumeration.
- Authenticated but not a member of the project's org → 403.
- User in org B accessing org A's project while org A is active → denied.
- Membership removal → immediate revocation (re-verified every request; no long-lived org in token).

### 4.5 Context propagation
- Background jobs: record `organizationId` on the job run; the job function re-derives and enforces org scope.
- Notifications: `recipientUserId` + `organizationId` (derived from the related project/org); list/mark-as-read scoped to recipient's membership in that org.
- Webhooks: map the provider event → instruction → project → org; reject mutations where the webhook context does not match the record's org.

---

## 5. Role and Permission Matrix

Three layers compose:

| Layer | Scope | Values | Governs |
|---|---|---|---|
| `User.role` | Global (existing) | CONTRACTOR, CLIENT, CONSULTANT_ENGINEER, PROCUREMENT_OFFICER, AUDITOR, ADMIN | Existing project-level RBAC / PERMISSIONS matrix |
| `OrganizationMembership.role` | Organization | OWNER, ADMIN, PROJECT_MANAGER, MEMBER | Org membership, org settings, creating projects in the org |
| `ProjectMembership.role` | Project | OWNER, ADMIN, PROJECT_MANAGER, MEMBER, VIEWER | Project-specific actions |
| `ProjectMembership.permissions` | Project | JSON array | Fine-grained project permission overrides |

**Composition rule:** The effective permission on a project = `hasActiveOrgMembership(projectOrg)` AND `hasProjectMembership` AND (`ProjectMembership.role`/`permissions` grants the action) AND (`User.role` satisfies the existing PERMISSIONS matrix for that action type). The most restrictive layer wins.

Existing `PERMISSIONS` matrix (`backend/src/authz/permissions.ts`) is preserved unchanged for `User.role`-based checks; it is now evaluated **after** org + project membership are confirmed.

---

## 6. Existing-User Onboarding Design

Inspected state: 694 users, 0 projects, 0 contractors, 0 organizations. Roles: CONTRACTOR 344, CLIENT 334, AUDITOR 16, ADMIN 0.

### Recommended onboarding (preserves all accounts, no accidental exposure)

1. **Personal workspace per user (default).** Each existing user gets a personal organization named after them (e.g., "<fullName>'s workspace"), with the user as OWNER. This gives every user an org context without exposing them to other users. This is safe because there are no projects to leak.
   - Do **not** infer a company name from `fullName`.
   - Do **not** create one shared "system" org and add all users — that would let all users see each other's future project data.

2. **Company registration (opt-in).** A user may register a company → creates a real `Organization` with `legalName`/`registrationNumber`, becomes OWNER, and can invite others. Duplicate-organization prevention: unique constraint on `registrationNumber` (when provided) and a soft match check on normalized `name` before creation; surface a "this company may already exist" prompt rather than silently creating duplicates.

3. **Inviting existing users.** Organization admin sends `OrganizationInvitation` by email; existing user accepts and gains `OrganizationMembership`. Access remains per-project via `ProjectMembership`.

4. **Existing Contractor records.** None currently (0 contractors). In a production cutover, each `Contractor` (linked 1:1 to `User.userId`) is associated with the contractor user's organization. A `Contractor` record is usable only within its owner organization's projects; cross-org use requires an explicit `ProjectOrganization` + `ProjectMembership` for the contractor's user.

5. **Users belonging to multiple organizations.** Supported via multiple `OrganizationMembership` rows; one active org per request (org switcher). Project access is always evaluated against the active org's `ProjectMembership` for that project.

**No existing account is deleted, disabled, or exposed to another user.** Historical `AuditLog`/`Notification` rows are tied to the user's default organization (see Section 7).

---

## 7. Notification and Audit Ownership Strategy

| Notification type | Ownership | Scoping rule |
|---|---|---|
| User-only (account, security, billing) | User | `recipientUserId`; visible only to that user |
| Project (evidence submitted, milestone verified) | Project | `recipientUserId` + `organizationId` (derived from project); scoped to recipient's membership in the project's org |
| Organization (membership change, settings) | Organization | `organizationId`; scoped to members of that org |
| Global/system (platform announcements) | System | explicitly flagged `isGlobal`; readable by system admins only |

**Design:** Add nullable `organizationId` to `Notification`. `findRecipientNotifications` filters by `recipientUserId` AND (if the notification has an `organizationId`) the recipient's ACTIVE membership in that org. Project-linked notifications inherit the project's org.

**AuditLog:**
- Existing 685 entries: keep as-is; they are system records keyed by `userId`. Do **not** arbitrarily assign an `organizationId` where ownership cannot be established. Add nullable `organizationId` for future entries; populate it when the actor's active org is known, otherwise leave NULL and treat as system-level.
- Future audit events: record `organizationId` from `req.tenant` when available; system/admin actions record NULL or the system org. Cross-org audit reads require an explicitly authorized system-administrator role.

---

## 8. Payment IDOR Findings (Exact Code References)

**Confirmed: approvePayment, createTransaction, and submitPayment do not enforce project/user ownership or organization context in the service layer.**

| Function | File:Line | Ownership/org check? | Finding |
|---|---|---|---|
| `approvePaymentInstruction` | `backend/src/services/payment.service.ts:134` | Checks `project.clientId === approverId` only (line 149). **No organization membership check.** | The controller passes `req.user!.id` as `approverId` (`payments.controller.ts:42`). A client who is `clientId` on a project can approve, but there is no verification that the approver is a member of the project's organization. Under multi-tenancy, org membership must be added. |
| `createPaymentTransaction` | `backend/src/services/payment.service.ts:195` | **None.** Loads instruction by ID, checks status + beneficiary only. | `payments.controller.ts:50` passes `req.params.paymentId`. Any authenticated user with the instruction ID can create a transaction — **confirmed IDOR**. No project ownership, no user ownership, no org check. Route is role-gated (`authorize("CLIENT","ADMIN")`) but role ≠ project ownership. |
| `submitPaymentInstruction` | `backend/src/services/payment.service.ts:236` | **None.** Loads instruction by ID; checks beneficiary/dispute-hold/eligibility/funds only. | `payments.controller.ts:63`. Any authenticated user with the instruction ID can submit — **confirmed IDOR**. Route role-gated but no ownership check. |
| `transitionPaymentInstruction` (cancel) | `backend/src/services/payment.service.ts:540` | **None.** Transitions by ID only. | `payments.controller.ts:94` — IDOR on cancel. |
| `getPayment` / `listPayments` | `backend/src/controllers/payments.controller.ts:68` / `:78` | `getPayment` uses `canAccessPayment` (clientId or contractor userId); `listPayments` checks project client/contractor. | These two do check project ownership but **not organization membership**. Under multi-tenancy they must also verify `project.organizationId === actor.org`. |
| `checkPaymentEligibility` | `backend/src/services/eligibility.service.ts:11` | **None.** Validates business rules only, no caller ownership. | Called by create/submit; does not address IDOR. |

**Required fix (design):** Every payment service entry point must resolve the caller's organization and verify `paymentInstruction.project.organizationId === caller.org` (and the caller is a project participant with the appropriate project role) before mutating. `createPaymentTransaction`/`submitPaymentInstruction`/`transitionPaymentInstruction` currently lack even a user-ownership check.

---

## 9. Background-Job Findings

- `operationalJobRun` is referenced via `(prisma as any)` in `backend/src/services/ops/job-runner.service.ts:30,37,47,51,55,65,66,67`. It is **not defined in `backend/prisma/schema.prisma`** — a latent/unmapped persistence mechanism.
- `job-runner.service.ts` uses `pg_try_advisory_lock` for concurrency and has **no organization context** (`jobKey`, `dedupeKey`, `trigger`, `fn` only).
- `operational-status.service.ts:10-15` also uses `(prisma as any)` for `paymentReconciliation` and `notification` counts with fields (`emailStatus`) not obviously present in the schema.
- **Design:** Before use in a multi-tenant system, `operationalJobRun` must be added to the schema with `organizationId`, and `runDurableJob` must accept/enforce `organizationId`. Job functions must re-derive org scope from the job's organization and reject any DB access outside it. The advisory lock is per jobKey only, not per org — an org could starve another org's job if keys collide; namespace keys by org.

---

## 10. Public Verification Design

**Problem:** `backend/src/services/evidence/verification.service.ts:171` `comparePublic` is unauthenticated and resolves any `evidenceVersionId`/`evidenceId` by ID. It returns only `status`, `meaning`, `transactionHash`, `blockNumber` (no file content, no uploader, no project name) — but ID enumeration reveals evidence existence and verification state across organizations.

**Design (preserve legitimate public use, prevent enumeration):**
1. Keep the endpoint unauthenticated but **strictly rate-limited** (existing `publicVerifyRateLimit`).
2. Return **only**: `status` (MATCH/MISMATCH/PENDING/UNAVAILABLE), `meaning`, and (only when a confirmed blockchain anchor exists and matches the stored hash) `transactionHash` + `blockNumber`.
3. **Never** return `evidenceId`, `evidenceVersionId`, `fileName`, `fileSize`, uploader, project name, organization name, or any PII.
4. Do **not** confirm whether an ID exists distinct from whether it verifies — always return a generic result shape; treat unknown IDs as `UNAVAILABLE` (already the behavior) without distinguishing "not found" from "unverifiable".
5. Require the caller to possess both `evidenceId` (or `evidenceVersionId`) **and** the submitted file bytes; a valid file that hashes to the stored fingerprint is the proof of knowledge. Do not allow verification by ID alone.
6. Optionally gate public verification behind an explicit `isPubliclyVerifiable` flag on `Evidence`/`EvidenceVersion` so organizations can opt evidence in/out.

This preserves the legitimate use case (a third party with a file and a reference can confirm a fingerprint match) while preventing cross-org enumeration of evidence existence/metadata.

---

## 11. Migration Plan

### Inspected development database (694 users, 0 projects)
1. Create an `Organization` + `OrganizationMembership(ACTIVE, OWNER)` per existing user (personal workspace named after the user). Do not infer company names.
2. Add nullable `organizationId` to `Project`, `Notification`, `AuditLog` (future).
3. Backfill: no projects exist, so no project backfill. Notify/Audit rows keep `userId`; `organizationId` left NULL for historical rows (ownership not established).
4. Migration is additive (new tables + nullable columns); reversible by dropping new tables/columns before any data depends on them.

### Possible production database (existing projects)
1. For each `Project`, determine its organization from `contractorId` (→ Contractor.user → that user's org) or `clientId`. **Do not guess.** If ambiguous (client and contractor belong to different orgs, or neither has a clear org), flag for manual resolution and leave `organizationId` NULL with access denied until resolved.
2. Create `ProjectOrganization` rows for the client org and contractor org (participation roles CLIENT/CONTRACTOR).
3. Create `ProjectMembership` rows for the project's client user and contractor user with appropriate project roles.
4. For every other project-scoped table, organization ownership is inherited transitively through `Project.organizationId` — no per-row backfill needed.
5. Manual-resolution queue: any project where ownership cannot be established from `clientId`/`contractorId`.

### Ambiguous / orphaned records
- Never silently assign project ownership based on guesswork.
- Records with unresolvable ownership → `organizationId = NULL`, excluded from all org-scoped queries, surfaced in an admin reconciliation queue.
- Migration must be idempotent and must not delete, duplicate, or expose existing data.

---

## 12. Ordered Implementation Batches and Acceptance Tests

### Batch 1 — Schema & tenant context
- Add `Organization`, `OrganizationMembership`, `OrganizationInvitation`, `ProjectOrganization`, `ProjectMembership` models; add `organizationId` to `Project`/`Notification`/`AuditLog`; generate Prisma client.
- Add `resolveOrganization` middleware; `req.tenant`; org-switch endpoint.
- **Acceptance:** unauthenticated requests get 401; requests with an org the user is not a member of get 403/400; org switch works.

### Batch 2 — Authorization layer
- Update `access.service.ts`: add org to all `*ListWhere` helpers and `assert*` functions; add `tenantWhere`.
- Route-level org enforcement on all project-scoped endpoints (projects, milestones, evidence, contracts, payments, boq, variations, workforce, procurement, notifications, reporting).
- **Acceptance:** every project-scoped query includes an organization constraint (code review + test); cross-org ID returns 404.

### Batch 3 — Service & controller enforcement
- Fix payment IDOR: `createPaymentTransaction`, `submitPaymentInstruction`, `transitionPaymentInstruction`, `approvePaymentInstruction` add caller-org + project-ownership checks (references: `payment.service.ts:195,236,540,134`).
- Add org checks to `getPayment`/`listPayments` (`payments.controller.ts:68,78`).
- Fix `getById` bypasses so services enforce org, not just controllers.
- **Acceptance:** negative tests — Org A cannot read/write Org B's payments/evidence/BOQs/contracts by ID.

### Batch 4 — File, public, jobs, webhooks
- Org-scoped file download (file → evidence → milestone → project → org).
- Public verify: fingerprint-only result, no metadata, rate-limited (`verification.service.ts:171`).
- Add `organizationId` to `operationalJobRun` (schema) and enforce in `job-runner.service.ts`; namespace advisory locks by org.
- Webhook org validation (`paymentWebhook.controller.ts:8`).
- **Acceptance:** download requires full ownership-chain org check; public verify exposes no org data; jobs cannot cross org boundaries.

### Batch 5 — Migration & onboarding
- Default personal org per existing user; company registration + invitations; Contractor-org association.
- Manual-resolution queue for ambiguous projects.
- **Acceptance:** all 694 existing accounts preserved; no user exposed to another's data; idempotent; reversible before data dependency.

### Cross-cutting acceptance tests (negative + positive)
- Org A cannot view Org B's projects, evidence, download URLs, BOQs, payments, variations, contracts.
- Changing `projectId`/`paymentId`/`contractId`/`evidenceId` cannot bypass tenant checks.
- User in two orgs accesses only the active org's context.
- Membership removal immediately revokes access.
- Background jobs cannot cross org boundaries.
- System administrator retains explicitly authorized cross-org audit access.
- Existing project-level RBAC (`User.role` + PERMISSIONS matrix) preserved without regression.

---

## Security Uncertainties Resolved (read-only evidence)

**A. Payment IDOR** — Confirmed gaps in `payment.service.ts` (`approvePaymentInstruction:134`, `createPaymentTransaction:195`, `submitPaymentInstruction:236`, `transitionPaymentInstruction:540`) and `payments.controller.ts`. Service layer lacks caller-org and project-ownership checks; routes rely on role only.

**B. Background jobs** — `operationalJobRun` is not in `schema.prisma`; accessed via `(prisma as any)` in `job-runner.service.ts` and `operational-status.service.ts`; no tenant context. Must be added to schema with `organizationId` before multi-tenant use.

**C. Public verification** — `verification.service.ts:171` returns fingerprint-only results; no metadata leak but ID enumeration reveals existence/state. Design: rate-limit, generic result shape, opt-in public verifiability flag.

**D. Contractor/supplier relationships** — `Contractor` has `userId @unique` (1:1 to User); `Project.contractorId` links project to contractor; `ProjectInvitation` invites a contractor to a project. `listContractors()` (`contractor.repository.ts:22`) returns all contractors with no scoping — cross-org enumeration risk under multi-tenancy. Contractors must be associated with an organization and project access gated by `ProjectOrganization` + `ProjectMembership`.

**E. System administration** — No `ADMIN` users exist in the inspected DB (roles: CONTRACTOR 344, CLIENT 334, AUDITOR 16). Recommend a secure bootstrap: one system-admin organization with explicitly authorized cross-org audit role; ordinary privileged roles (ADMIN/AUDITOR/PROCUREMENT_OFFICER via `User.role`) remain org-bound, not cross-org by default.

---

**Scope respected:** This document is a read-only assessment. No code, schema, migration, or database changes were made. D-06 implementation must not begin until this revised architecture is reviewed and explicitly approved.
