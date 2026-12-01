# D-06A — Final Multi-Company Architecture (Read-Only Design)

**Repository:** `/home/abduli/Desktop/contractorproof`
**Status:** Read-only design refinement. No code, schema, migration, or database changes were made.
**Basis:** Read-only inspection of `backend/prisma/schema.prisma`, all backend `src/` modules, routes, controllers, services, repositories, middleware, and a read-only connection to the local Postgres DB (port 5433).
**Wait-state:** Implementation approval withheld; do not begin D-06/D-06A coding until this document is reviewed and explicitly approved.

---

## 0. Executive Summary of Corrections vs D-06

1. **Owner ≠ participant:** A Project has exactly one owning organization; participating organizations are recorded separately via `ProjectOrganization`. A participant can read/write per its `ProjectMembership` but is never treated as the owner.
2. **ProjectMembership attributable to a participating organization:** Every `ProjectMembership` references both a `userId` and the `organizationId` through which the user participates. Users may belong to multiple organizations and hold multiple memberships; authorization is evaluated against the **active organization context** of the request.
3. **Four-layer permission hierarchy:** platform (`User.role` + PERMISSIONS) → organization (`OrganizationMembership.role`) → project role (`ProjectMembership.role`) → fine-grained project permissions (`ProjectMembership.permissions`). Existing `User.role`/PERMISSIONS preserved; evaluated last, never bypassing org/project gating.
4. **Organization admin delegation:** Org admin manages org settings/memberships and may be delegated project-level roles, but does **not** automatically get unrestricted access to every project owned by the org.
5. **Personal workspace ≠ registered company:** Generic personal-workspace name; all 694 accounts preserved; optional subsequent company registration + invitations.
6. **Full lifecycle:** ownership transfer, membership reactivation, invitation expiry/consumption, project-member revocation, participating-organization removal, audit-history preservation.
7. **Complete Prisma relations, constraints, indexes, FK delete behavior, nullability, uniqueness.**
8. **Contractor/Supplier identity:** A registered company can have multiple employees/representatives; `Contractor` decoupled from 1:1 `User` representation.
9. **Public verification privacy contract:** fingerprint matching, private evidence, generic responses, blockchain-anchor verification.
10. **operationalJobRun drift investigated:** table does NOT exist in DB; `notification.emailStatus` column does NOT exist. Code references them via `(prisma as any)` — latent runtime failures.
11. **Production-safe staged migration:** nullable `organizationId`, ownership reconciliation, backfill validation, enforcement; local zero-projects ≠ production zero-projects.
12. **Payment IDOR separated:** focused immediate security fix + required negative tests, independent of tenancy migration.

---

## 1. Final Entity-Relationship Diagram

```
┌─────────────────────┐
│     User            │◄──┐
│ id, email, role.....│   │
└──────────┬──────────┘   │
           │ memberships │
           ▼             │
┌─────────────────────┐   │
│OrganizationMembership│──┘
│ orgId, userId, role │   │
│ status ACTIVE..     │   │
└──────────┬──────────┘   │
           │             │
           ▼ organization│
┌─────────────────────┐   │
│   Organization      │   │
│ id, slug, name..... │   │
│ ownerUserId........─┘   │
└──────────┬────────────┘
           │ owns
           ▼
┌─────────────────────┐
│     Project         │◄──┐
│ id, orgId...........│   │ participates
│ clientId, contractor│   │ via ProjectOrganization
└──────────┬──────────┘   │
           │ members      │
           ▼              │
┌─────────────────────┐  │
│ ProjectMembership   │─┘
│ projectId, userId,  │
│ orgId, role, perms  │
└─────────────────────┘
           ▲
           │ participates
┌─────────────────────┐
│ ProjectOrganization │
│ projectId, orgId,   │
│ participationRole   │
└─────────────────────┘
           ▲ organizations
           │
    ┌──────┴──────┐
    ▼             ▼
┌─────────┐ ┌─────────────┐
│ Contractor││ Organization│  (separate; linked via memberships)
└─────────┘ └─────────────┘

Project ───► Milestone ───► Evidence/Verification/Attestation/Correction/Dispute
Project ───► Contract/ContractVariation/Boq/Payment*/Procurement*/Workforce*
Project ───► Notification ───┐
                              ▼ (organizationId derived from project or NULL)
                              AuditLog (organizationId nullable)
```

All project-scoped records inherit organization ownership transitively through `Project.organizationId`. Participating-organization access flows through `ProjectOrganization` + `ProjectMembership`, **never** through ownership of the project.

---

## 2. Final Prisma Model Definitions (Additive Only)

No existing models are modified in this phase. New models and one additive column on `Project`/`Notification`/`AuditLog`.

```prisma
model Organization {
  id                String   @id @default(uuid())
  name              String          // display name
  slug              String   @unique
  legalName         String?         // registered company name
  registrationNumber String?       // CRB / business registration (unique when present)
  ownerUserId       String
  settings          Json?    @default("{}")
  isActive          Boolean  @default(true)
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  Owner             User     @relation(fields: [ownerUserId], references: [id])
  Memberships       OrganizationMembership[]
  Projects          Project[]             // owned by this org
  Participations    ProjectOrganization[] // projects this org participates in
  Invitations       OrganizationInvitation[]
  AuditLog          AuditLog[]            // org-scoped audit events
  Contractors       Contractor[]          // contractors registered under this org

  @@index([slug])
  @@index([ownerUserId])
  @@index([registrationNumber])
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
  leftAt         DateTime?

  Organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  User           User       @relation(fields: [userId], references: [id], onDelete: Cascade)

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

  Organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  User           User       @relation(fields: [invitedByUserId], references: [id])

  @@index([organizationId])
  @@index([tokenHash])
  @@index([status])
  @@index([email, status])
}

model ProjectOrganization {
  id                  String   @id @default(uuid())
  projectId           String
  organizationId      String
  participationRole   ProjectParticipationRole
  joinedAt            DateTime @default(now())
  leftAt              DateTime?

  Project             Project  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  Organization        Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([projectId, organizationId])
  @@index([projectId])
  @@index([organizationId])
}

model ProjectMembership {
  id                  String   @id @default(uuid())
  projectId           String
  userId              String
  organizationId      String   // the participating org through which the user accesses
  role                ProjectRole @default(MEMBER)
  permissions         Json?    @default("[]")
  invitedByUserId     String?
  joinedAt            DateTime @default(now())
  leftAt              DateTime?

  Project             Project  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  User                User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  Organization        Organization @relation(fields: [organizationId], references: [id])

  @@unique([projectId, userId])
  @@index([projectId])
  @@index([userId])
  @@index([organizationId])
}

enum OrgRole { OWNER ADMIN PROJECT_MANAGER MEMBER }
enum MembershipStatus { ACTIVE PENDING REMOVED }
enum InvitationStatus { PENDING ACCEPTED REJECTED EXPIRED CANCELLED }
enum ProjectParticipationRole { CLIENT CONTRACTOR CONSULTANT ENGINEER AUDITOR OBSERVER }
enum ProjectRole { OWNER ADMIN PROJECT_MANAGER MEMBER VIEWER }
```

**Additive column on `Project`:**
```prisma
// added to existing Project model:
organizationId String
Organization   Organization @relation(fields: [organizationId], references: [id])
@@index([organizationId])
```

**Additive nullable columns:**
- `Notification.organizationId String?` (+ index)
- `AuditLog.organizationId String?` (+ index)

---

## 3. Owner vs Participant Query-Scoping Rules

### Rule 1: Ownership boundary
The **owning organization** (`Project.organizationId`) created and administers the project. Only the owning org (via its members with project roles) can:
- Transfer ownership, delete/archive the project, change `organizationId`.
- Add/remove participating organizations (`ProjectOrganization`).

### Rule 2: Participation boundary
A **participating organization** is recorded in `ProjectOrganization(projectId, organizationId, participationRole)`. Membership in a participating org does **not** confer ownership. A participant's individual access is solely via `ProjectMembership(projectId, userId, organizationId=itsOrg, role)`.

### Rule 3: Query scoping (every list/get)
For actor `A` with active org `O`:
- **Project-level access:** `Project WHERE id = ? AND (organizationId = O [owner ops] OR EXISTS ProjectOrganization WHERE projectId = ? AND organizationId = O)`.
- **Child-record access** (Evidence, Payment, Boq, Contract, ...): always join through `Project` and require `Project.organizationId = O` (owner ops) or project-participation by `O`. Never `findUnique(child, { id })` alone.
- **Cross-org ID lookup:** return 404 (not 403) to avoid enumeration.

### Rule 4: Multi-org user
User `U` belongs to orgs O1 and O2. On each request `U` selects an active org `O_active`. All project access is evaluated against `O_active`'s memberships. Membership in O2 does not grant access to O1's projects while O1 is active.

### Rule 5: Organization admin ≠ project access
`OrganizationMembership.role = ADMIN` lets a user manage the org (settings, memberships, invitations) and create projects in the org. It does **not** auto-grant `ProjectMembership` on every org project. Project access still requires an explicit `ProjectMembership` (or an explicitly delegated "org admin can manage all org projects" flag, evaluated per project).

---

## 4. Final Role & Permission Matrix

### Four layers (most restrictive wins)

| Layer | Scope | Actor field | Values | Governs |
|---|---|---|---|---|
| Platform | Global | `User.role` | CONTRACTOR, CLIENT, CONSULTANT_ENGINEER, PROCUREMENT_OFFICER, AUDITOR, ADMIN | Existing PERMISSIONS matrix (project-level action eligibility) |
| Organization | Org | `OrganizationMembership.role` | OWNER, ADMIN, PROJECT_MANAGER, MEMBER | Org membership, org settings, inviting members, creating projects in org |
| Project role | Project | `ProjectMembership.role` | OWNER, ADMIN, PROJECT_MANAGER, MEMBER, VIEWER | Project-level responsibilities |
| Fine-grained | Project | `ProjectMembership.permissions` (JSON []) | e.g. `["evidence:upload", "payment:approve"]` | Overrides/grants specific actions |

**Composition:**
```
effective_allowed(U, P, action) =
  U.activeMembership.org == P.org OR P.participatingOrgs contains U.activeMembership.org
  AND U has ProjectMembership on P (or delegated org-admin-per-project)
  AND ProjectMembership.role permits action
  AND (ProjectMembership.permissions allows OR no fine-grained restriction)
  AND User.role in PERMISSIONS[action]   // existing matrix, preserved
```
All conditions must hold; failure at any layer → 403/404.

### Existing `User.role` + PERMISSIONS transition
- `PERMISSIONS` (`backend/src/authz/permissions.ts`) is preserved unchanged. It now answers "given project access is already granted, is this `User.role` allowed to perform action X?"
- It is evaluated **after** org + project membership. This prevents legitimate project-specific responsibilities from being blocked (org+project gate first) while not weakening security (PERMISSIONS still applies).

### Example authorization decisions

| Scenario | Active org | Project org | Membership | User.role | PERMISSIONS | Decision |
|---|---|---|---|---|---|---|
| Contractor employee of Org C uploads evidence on Project P (owned by Org Client, C participates) | Org C | Org Client | ProjectMembership exists via Org C, role MEMBER | CONTRACTOR | EVIDENCE_UPLOAD ✓ | ALLOWED |
| Same user, Org D active (not on P) | Org D | Org Client | none | CONTRACTOR | ✓ | DENIED (no project membership) |
| Org C admin (no ProjectMembership on P) | Org C | Org Client | org membership only | ADMIN | all | DENIED (org admin ≠ project access) |
| Org Client owner creates project | Org Client | Org Client | owner auto OWNER | CLIENT | PROJECT_WRITE ✓ | ALLOWED |
| Auditor of Org A reads Org B project | Org A | Org B | none | AUDITOR | DISPUTE_READ ✓ | DENIED (no org/project link) |

---

## 5. Membership & Invitation Lifecycle

### Organization
1. **Create:** registered user creates org → becomes `OWNER`; `OrganizationMembership(ACTIVE, OWNER)` created.
2. **Invite:** org admin/Owner creates `OrganizationInvitation(PENDING)` with single-use `tokenHash`, `expiresAt`.
3. **Accept:** invitee (existing or new user) validates token → `OrganizationMembership(ACTIVE, invited role)`; invitation → ACCEPTED; token consumed (cannot be reused).
4. **Revoke/remove:** set `OrganizationMembership.status = REMOVED` (+ `leftAt`). Checked every request → immediate revocation.
5. **Reactivate:** set `status = ACTIVE` (if not permanently banned). New membership row if prior was hard-deleted.
6. **Expiry:** `PENDING` invitations past `expiresAt` → EXPIRED; no longer consumable.
7. **Ownership transfer:** current `OWNER` designates new `ownerUserId` on `Organization`; both must be ACTIVE members. Old owner demoted (optional). Audit event recorded.

### Project
1. **Create:** owning org creates `Project(organizationId = owner's org)`; creator gets `ProjectMembership(role = OWNER)`.
2. **Add participating org:** owner adds `ProjectOrganization(projectId, orgId, participationRole)`.
3. **Add member:** owner/granter creates `ProjectMembership(projectId, userId, organizationId=<user's participating org>, role)`. User must be ACTIVE member of that org.
4. **Revoke member:** set `ProjectMembership.leftAt`. Immediate effect on next request.
5. **Remove participating org:** set `ProjectOrganization.leftAt`; cascade: all `ProjectMembership` rows where `organizationId = removedOrg` get `leftAt` (or are removed). Audit event recorded.
6. **Org switch:** user selects active org per request; all access re-evaluated.

---

## 6. Contractor & Supplier Identity Design (Multi-Representative)

**Problem:** Current `Contractor.userId @unique` forces 1:1 to a single `User`. A registered company must support multiple employees/representatives.

**Design:**
- `Contractor` represents the **company**, not a person. Add `organizationId` linking the contractor to its owning organization. Remove/loosen the 1:1 `userId` uniqueness (make `userId` nullable/non-unique or replace with a `ContractorRepresentative` join).
- `ContractorRepresentative(contractorId, userId, role, status)` — many users can represent one contractor; one user can represent multiple contractors (across orgs).
- `Project.contractorId` remains, but access is via the contractor's organization + the individual's `ProjectMembership`.
- **Supplier:** external suppliers are `ProcurementRequest.supplierName`/quotation data plus optional `ProcurementLink` to a `ProcurementRecord` (external/NEST OCDS). Supplier identity is procurement-scoped, not org-scoped unless the supplier registers as an organization.

**Existing Contractor records (0 in inspected DB):** In production cutover, associate each `Contractor` with its linked `User`'s organization; create `ContractorRepresentative(userId = contractor.userId)`.

---

## 7. Public Verification Privacy Contract

**Endpoint:** `POST /api/v1/public/verify` (unauthenticated, rate-limited via `publicVerifyRateLimit`).

**Inputs:** file bytes + `evidenceId` or `evidenceVersionId`.

**Outputs (only these):**
- `status`: MATCH / MISMATCH / PENDING / UNAVAILABLE
- `meaning`: human-readable, no PII
- `transactionHash` + `blockNumber` **only** when a confirmed blockchain anchor exists and its `evidenceHash` matches the submitted file's hash.

**Never returned:** `evidenceId`, `evidenceVersionId`, `fileName`, `fileSize`, mimeType, uploader, project name, organization name, storage key, sha256, any PII.

**Anti-enumeration:**
- Unknown/unverifiable IDs → `UNAVAILABLE` (indistinguishable from "not found").
- Always return the same response shape regardless of whether the ID exists.
- Verification requires file bytes whose hash matches the stored fingerprint; ID alone is insufficient proof of knowledge.
- Optional: `Evidence.isPubliclyVerifiable` boolean gate (opt-in per evidence).

**Blockchain-anchor verification:** A `MATCH` is authoritative only when `proof.evidenceHash` normalizes to the stored `sha256` AND the event is confirmed (`txHash` + `blockNumber > 0`). Otherwise `PENDING`/`UNAVAILABLE`.

---

## 8. Background-Job & Webhook Tenant-Context Design

### Findings (code-referenced, verified against DB)
- `operationalJobRun` **does not exist** in the database (returns null). `job-runner.service.ts` accesses it via `(prisma as any)` — latent runtime failure.
- `notification.emailStatus` **does not exist** on the `notification` table. `operational-status.service.ts:13-14` references it — latent runtime failure.
- `runDurableJob` has **no organization context**; advisory lock is per `jobKey` only (not namespaced by org).

### Design
1. Add `operationalJobRun` to Prisma schema with fields: `id, jobKey, dedupeKey?, organizationId?, trigger, status, leaseOwner, leaseExpiresAt, startedAt, finishedAt, attempt, errorMessage, summary, createdAt` (+ indexes on `jobKey`, `organizationId`, `status`).
2. `runDurableJob(input { ..., organizationId? })`: record `organizationId` on the job run. The job function `fn` receives `{ runId, leaseOwner, organizationId }` and must re-derive/enforce org scope for all DB access.
3. Namespace advisory locks by org: `lockKey = hash(orgId + jobKey)` so one org cannot starve another.
4. `getOperationalJobStatus` scoped by optional `organizationId`; system admins see all.
5. **Webhooks:** `paymentWebhook.controller.ts:8` — reconcile maps provider event → `PaymentInstruction` → `Project` → `organizationId`. Reject mutation if webhook context doesn't match record's org (or if webhook is a platform-level system op with explicit admin authorization).
6. All job/webhook mutations must include `organizationId` in WHERE clauses; no org-scoped write without it.

---

## 9. Notification & Audit Ownership Strategy

| Type | Ownership | Scoping |
|---|---|---|
| User-only (account/security/billing) | User | `recipientUserId` only |
| Project (evidence submitted, milestone verified) | Project | `recipientUserId` + `organizationId` (derived from project) |
| Organization (membership/settings) | Organization | `organizationId` |
| Global/system (platform announcements) | System | `isGlobal = true`, `organizationId = NULL`; system admins only |

**`Notification`:** add nullable `organizationId`. `findRecipientNotifications(recipientUserId)` filters by recipient + (if `organizationId` set) recipient's ACTIVE membership in that org. Project-linked notifications inherit the project's org at creation time.

**`AuditLog`:**
- Existing 685 entries: keep as-is (keyed by `userId`). Do **not** assign `organizationId` where ownership cannot be established. Add nullable `organizationId` for future entries.
- Future entries: populate `organizationId` from `req.tenant` when available; NULL for platform/system actions. Cross-org audit reads require explicitly authorized system-administrator role.
- Append-only; never rewrite historical records.

---

## 10. Migration Plan

### Inspected development database (694 users, 0 projects)
1. **Additive schema only:** new tables + nullable `organizationId` on `Project`/`Notification`/`AuditLog`. No existing columns altered.
2. **Personal workspace per user:** create one `Organization` per user with a **generic** name (e.g., `"<fullName>'s Workspace"`), `isActive = true`, user as `OWNER`, `OrganizationMembership(ACTIVE, OWNER)`. Name is generic — does **not** imply registered-company identity.
3. **No account is disabled, deleted, or exposed** to another user.
4. **Company registration (opt-in, subsequent):** user registers a company → new `Organization` with `legalName`/`registrationNumber`; unique constraint on `registrationNumber` prevents duplicates; soft match on normalized `name` prompts "possible duplicate" rather than creating silently.
5. **Invitations:** existing users invited via `OrganizationInvitation` → `OrganizationMembership`.
6. **Backfill validation:** zero projects → nothing to backfill; verify row counts match before/after.

### Possible production database (existing projects)
**Staged, nullable, reversible:**

- **Stage 1 (additive, no enforcement):** Add tables + nullable `organizationId`. All existing queries continue to work (NULL org → treated as unassigned/legacy). No data moved.
- **Stage 2 (ownership reconciliation):** For each `Project`, determine org from `contractorId` → `Contractor` → `User` → that user's org, or `clientId` → org. **Never guess.** If ambiguous (client/contractor in different orgs, or neither resolvable), set `organizationId = NULL` and surface in an admin reconciliation queue; access to that project is denied until resolved.
- **Stage 2b:** Create `ProjectOrganization` rows for client org + contractor org. Create `ProjectMembership` for client user and contractor user.
- **Stage 3 (backfill validation):** Validate every project-scoped row is reachable through a project with a resolvable org or is flagged NULL. Run backfill-validation queries; report orphaned/ambiguous records.
- **Stage 4 (enforcement):** Once backfill validated, enable org enforcement in code paths (not in this phase).

**Ambiguous/orphaned records:** `organizationId = NULL`, excluded from all org-scoped queries, surfaced in reconciliation. Never silently assign based on guesswork.

**Reversibility:** Stages 1–2 are additive (new tables/columns nullable). Dropping new tables/columns before Stage 4 enforcement restores prior behavior.

---

## 11. Immediate Payment IDOR Security Fix (Separate from Tenancy Migration)

**Problem (confirmed, code-referenced):**
- `createPaymentTransaction` (`backend/src/services/payment.service.ts:195`): loads instruction by ID, no caller-ownership/org check. `payments.controller.ts:50`.
- `submitPaymentInstruction` (`payment.service.ts:236`): same. `payments.controller.ts:63`.
- `transitionPaymentInstruction` (cancel) (`payment.service.ts:540`): same. `payments.controller.ts:94`.
- `approvePaymentInstruction` (`payment.service.ts:134`): checks `project.clientId === approverId` only; no org membership. `payments.controller.ts:42`.
- `checkPaymentEligibility` (`eligibility.service.ts:11`): business rules only, no caller ownership.

**Focused fix (design, independent of tenancy):**
Every payment service entry point must resolve the caller's organization and verify `paymentInstruction.project.organizationId === caller.org` **and** the caller is a project participant with the appropriate project role, before mutating. `getPayment`/`listPayments` (`payments.controller.ts:68,78`) already check project client/contractor but must add org membership.

**Required negative tests:**
- Org A user cannot `approve`/`createTransaction`/`submit`/`cancel` Org B's payment instruction by ID (404).
- Authenticated user with a valid `paymentId` from another org cannot mutate (403/404).
- `approvePayment` requires caller to be the project client **and** a member of the project's org.
- Role alone (CLIENT/ADMIN) without project/org membership cannot bypass.

---

## 12. Ordered Implementation Batches & Acceptance Tests

### Batch 1 — Schema & tenant context
Add org/membership/project-membership models; nullable `organizationId` on `Project`/`Notification`/`AuditLog`; generate Prisma client; `resolveOrganization` middleware + `req.tenant`; org-switch endpoint.
**Acceptance:** 401 unauthenticated; 403/400 for org user isn't member of; org switch works.

### Batch 2 — Authorization layer
Update `access.service.ts`: org-scoped `*ListWhere` helpers + `assert*` functions; `tenantWhere`. Route-level org enforcement on all project-scoped endpoints.
**Acceptance:** every project-scoped query includes org constraint; cross-org ID → 404.

### Batch 3 — Payment IDOR fix (immediate security) + service/controller enforcement
Add caller-org + project-ownership to payment service entry points (`payment.service.ts:134,195,236,540`); `getPayment`/`listPayments` org checks; fix `getById` bypasses.
**Acceptance:** negative tests from Section 11 pass.

### Batch 4 — File, public, jobs, webhooks
Org-scoped file download; public verify privacy contract; `operationalJobRun` schema + org-scoped job-runner; webhook org validation.
**Acceptance:** download requires full ownership-chain org check; public verify exposes no org data; jobs cannot cross org boundaries.

### Batch 5 — Migration & onboarding
Personal workspace per user; company registration; invitations; Contractor/supplier identity; reconciliation queue for ambiguous projects.
**Acceptance:** all 694 accounts preserved; no cross-exposure; idempotent; reversible pre-enforcement.

### Cross-batch acceptance tests (negative + positive)
- Org A cannot view Org B's projects, evidence, downloads, BOQs, payments, variations, contracts.
- ID substitution (`projectId`/`paymentId`/`contractId`/`evidenceId`) cannot bypass tenant checks.
- User in two orgs accesses only active org's context.
- Membership removal → immediate revocation.
- Background jobs cannot cross org boundaries.
- System admin retains explicitly authorized cross-org audit access.
- Existing project RBAC preserved (no regression).

---

## 13. Unresolved Risks & Assumptions

1. **Schema drift:** `operationalJobRun` table and `notification.emailStatus` column do not exist in the DB but are referenced in code via `(prisma as any)`. These must be reconciled (migrations applied or code corrected) before D-06A implementation; otherwise runtime failures.
2. **Migration files vs applied:** 63 migration files exist; only ~38 applied. Production cutover must reconcile the migration ledger before applying tenancy migrations.
3. **Frontend org context:** Frontend has no organization picker/`X-Organization-Id` contract; UI for org switch, membership, invitations must be designed (out of scope for backend design, but required for end-to-end).
4. **`Account`/`JournalEntry`/`LedgerEntry` org ownership:** not definitively classified; funding accounts may be org-owned or global chart-of-accounts. Decision deferred.
5. **No ADMIN users exist** locally (roles: CONTRACTOR 344, CLIENT 334, AUDITOR 16). Production admin bootstrap for cross-org audit role must be defined.
6. **Local DB has 0 projects** — not evidence that production has 0 projects. Migration plan assumes possible production project data and requires ownership reconciliation (Stage 2).
7. **`Contractor.userId @unique`:** changing to multi-representative requires a migration on `Contractor` not yet designed in detail (join-table `ContractorRepresentative` proposed).
8. **Prisma client must be regenerated** after schema changes before `tsc` passes (current tsc errors are from ungenerated client, not design defects).

---

**End of D-06A design.** Read-only. No implementation until explicitly approved.
