# ContractorProof — Audit & Improvement Plan

## Deliverable 1: Repository audit

Existing system is a mature monorepo: Express/TS backend, React/Vite frontend, Prisma/PostgreSQL, JWT+RBAC, Hardhat contracts. Frontend build passes (tsc + vite). Feature modules cover auth, projects, milestones, evidence, payments, contractors, passports, disputes, corrections, invitations, contracts, notifications, verification, procurement/NEST, CRB. Shared UI primitives exist (Button, Card, DataTable, StatusBadge, EmptyState, LoadingState, ErrorState, AppShell, Sidebar, MobileNav). i18n (en/sw) present. Backend has services/repositories/middleware/routes and tests via vitest.

## Deliverable 2: Reference comparison

Reference ZIP is a Next.js+Drizzle demo ("contractorproof-master-project-report"). It must NOT replace our stack. Adaptable ideas: forest-green branding, off-white bg, white cards, rounded corners, status badges, green progress, responsive nav/sidebar, professional tables/dashboards, forms/dialogs, Lucide icons. Reject: Next.js migration, Drizzle, demo data as production, shared-workspace seeding, no real auth.

## Deliverable 3: Implementation plan

1. Design tokens: align Tailwind theme to forest-green palette + off-white bg (smallest change: extend tailwind config + CSS vars).
2. Refine shared primitives to match reference polish (Card, Button, StatusBadge, DataTable) — reuse existing.
3. Page-by-page polish: Dashboard → Projects → Milestones → Evidence → Payments → Contractors → Passport → Disputes → Documents → Activity → Settings, connecting to existing APIs.
4. RBAC-aware nav already in place; verify role gates.
5. Preserve payment/dispute/evidence invariants; no schema changes.

Risks: over-styling causing test breakage; keep changes incremental and run frontend build + tests after each.

## Deliverable 4-6: Pending implementation

No code changes made yet beyond this audit. Next step: apply design-token + primitive polish, then page improvements, with build/test verification.
" filePath="/home/abduli/Desktop/contractorproof/docs/AUDIT_AND_PLAN.md