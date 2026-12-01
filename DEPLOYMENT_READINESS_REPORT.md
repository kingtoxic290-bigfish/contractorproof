# ContractorProof — Staging Deployment Readiness Audit

**Prepared:** 2026-11-21
**Repository:** https://github.com/kingtoxic290-bigfish/contractorproof.git
**Status:** Inspection Only — No Changes Made

---

## 1. Repository and GitHub

### 1.1 Repository Structure
```
/home/abduli/Desktop/contractorproof/
├── backend/                    # Express + TypeScript API
├── frontend/                   # React + Vite + TypeScript SPA
├── contracts/                  # Hardhat + Solidity 0.8.24
├── docs/                       # Architecture, API, delivery reports
├── docker-compose.yml          # PostgreSQL 16 only
├── .env.example                # Environment template
├── launch-demo.sh              # Local orchestration script
├── seed-demo.sh                # Demo account creation
└── package.json                # Root (no workspaces)
```

### 1.2 Git Status
- **Remote:** `origin` → `https://github.com/kingtoxic290-bigfish/contractorproof.git`
- **Current Branch:** `main` (checked out)
- **Working Tree:** **Dirty** — 16 modified files, 24 untracked files (new migrations, new feature files)
- **Main Development Branch:** `main`
- **Other Branches:** Multiple feature branches (`agent/qa`, `integration/reconcile-gitlab`, `recovered/payment-integration`)

### 1.3 CI/CD Workflows
- **GitHub Actions:** **None** — No `.github/workflows/` directory exists
- **No automated CI/CD** configured

### 1.4 Deployment Branches
- **No dedicated deployment branches** exist (e.g., `staging`, `production`, `release/*`)
- All work happens on `main` or feature branches

---

## 2. Application Architecture

### 2.1 Frontend
| Property | Value |
|----------|-------|
| Framework | React 18.3.1 |
| Build Tool | Vite 6.3.6 |
| Language | TypeScript 5.9.2 |
| Routing | React Router 6.30.1 |
| Styling | Tailwind CSS 3.4.17 |
| i18n | i18next 26.4.2 (en, sw) |
| State | React Context + custom hooks |
| Tests | Vitest 3.2.4 + Testing Library |

**Build Commands:**
```bash
cd frontend
npm run build        # tsc -b && vite build
npm run dev          # vite (port 5173)
npm run preview      # vite preview
npm run lint         # eslint .
npm run test         # vitest run
```

**Output:** Static assets in `frontend/dist/` (served by any static file server)

### 2.2 Backend
| Property | Value |
|----------|-------|
| Framework | Express 4.21.2 |
| Language | TypeScript 5.9.2 (tsx for dev, tsc for build) |
| ORM | Prisma 6.16.1 (PostgreSQL) |
| Auth | JWT (jsonwebtoken 9.0.2) + Argon2 |
| Blockchain | ethers 6.15.0 |
| Email | nodemailer 10.0.15 (pluggable: SMTP/SendGrid/Postmark/noop) |
| Tests | Vitest 3.2.4 + Supertest |

**Build Commands:**
```bash
cd backend
npm run build        # prisma generate && tsc
npm run dev          # tsx watch src/server.ts (port 4000)
npm run start        # node dist/server.js
npm run test         # vitest run
npm run prisma:migrate   # prisma migrate dev
npm run migrate:deploy   # prisma migrate deploy (prod)
npm run prisma:seed      # tsx prisma/seed.ts
```

### 2.3 API Architecture
- **REST API** at `/api/v1/*` (42 route modules)
- **Authentication:** Bearer JWT tokens
- **Frontend → Backend:** Direct HTTP calls via `frontend/src/services/api/client.ts`
- **API Base URL:** Configured via `FRONTEND_URL` (backend) and `VITE_API_ORIGIN` (frontend)
- **Webhooks:** `/api/v1/payments/webhook` (AzamPay collection callbacks)

### 2.4 Ports
| Service | Port | Protocol |
|---------|------|----------|
| Frontend (Vite dev) | 5173 | HTTP |
| Backend API | 4000 | HTTP |
| PostgreSQL | 5433 (host) → 5432 (container) | TCP |
| Hardhat RPC | 8545 | HTTP (dev only) |

### 2.5 Runtime Dependencies
- **Node.js:** 20+ (per DEVELOPMENT.md)
- **PostgreSQL:** 16 (Alpine)
- **Docker:** For PostgreSQL container
- **No Redis, no message queue** — background jobs use in-process `setInterval` + Prisma advisory locks

---

## 3. Database

### 3.1 Technology
- **PostgreSQL 16** (Alpine Docker image)
- **Prisma ORM** 6.16.1 with Prisma Client

### 3.2 Schema & Migrations
- **58 migration files** in `backend/prisma/migrations/` (2026-09-24 through 2026-11-20)
- **120+ models** in `backend/prisma/schema.prisma`
- Key domains: Projects, Contractors, Evidence, Verification, Payments, Contracts, Programme, Workforce, Site Operations, Post-Handover, Reporting, Blockchain Events

### 3.3 Migration Strategy
- **Development:** `prisma migrate dev` (creates + applies)
- **Production/Staging:** `prisma migrate deploy` (applies only)
- **No down migrations** — all additive
- **Check constraints** used (require special migration handling per Prisma docs)

### 3.4 Persistent Storage
- **Evidence files:** Local filesystem at `STORAGE_PATH` (default `./storage`)
- **StorageService interface** — `LocalFilesystemStorageService` implemented; MinIO/S3 pluggable
- **No blob storage service** configured for production

### 3.5 Backup Requirements
- **Database:** Daily pg_dump or volume snapshots
- **File storage:** `STORAGE_PATH` volume backup
- **No automated backup** configured

---

## 4. Environment Configuration

### 4.1 Required Environment Variables (Names Only)

#### Backend (`backend/.env` from `.env.example`)
| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `PORT` | No (default 4000) | API server port |
| `JWT_SECRET` | **Yes (prod)** | ≥32 chars, unique secret |
| `ALLOW_INSECURE_JWT_SECRET` | Dev only | Allow weak secret locally |
| `FRONTEND_URL` | Yes | CORS origin (e.g., `https://staging.example.com`) |
| `STORAGE_PATH` | No (default `./storage`) | Evidence file storage |
| `RPC_URL` | No (default localhost:8545) | Ethereum RPC |
| `BLOCKCHAIN_PRIVATE_KEY` | **Prod** | Deployer private key |
| `CONTRACT_ADDRESS` | **Prod** | Deployed contract address |
| `CHAIN_ID` | **Prod** | Network chain ID |
| `BLOCKCHAIN_CONFIRMATIONS` | No (default 1) | Block confirmations |
| `OBP_BASE_URL` | No | Open Banking sandbox |
| `OBP_API_VERSION` | No | OBP version |
| `OBP_CONSUMER_KEY` | No | OBP credentials |
| `OBP_USERNAME` | No | OBP credentials |
| `OBP_PASSWORD` | No | OBP credentials |
| `PAYMENT_PROVIDER` | No (default mock) | `mock` or `azampay` |
| `COLLECTION_WEBHOOK_PROVIDER` | No (default mock) | `mock` or `azampay` |
| `AZAMPAY_MODE` | No (default sandbox) | `sandbox` or `production` |
| `AZAMPAY_APP_NAME` | If AzamPay | App name |
| `AZAMPAY_CLIENT_ID` | If AzamPay | Client ID |
| `AZAMPAY_CLIENT_SECRET` | If AzamPay | Client secret |
| `AZAMPAY_AUTHENTICATOR_BASE_URL` | If AzamPay | Auth endpoint |
| `AZAMPAY_CHECKOUT_BASE_URL` | If AzamPay | Checkout endpoint |
| `AZAMPAY_DISBURSEMENT_BASE_URL` | If AzamPay | Disbursement endpoint |
| `AZAMPAY_CALLBACK_USER` | If AzamPay | Callback user |
| `AZAMPAY_CALLBACK_PASSWORD` | If AzamPay | Callback password |
| `AZAMPAY_TIMEOUT_MS` | No (default 15000) | HTTP timeout |
| `AZAMPAY_AMOUNT_UNIT` | If AzamPay | Amount unit |
| `AZAMPAY_API_KEY` | If AzamPay | Portal API key |
| `AZAMPAY_CALLBACK_PUBLIC_KEY_PEM` | If AzamPay | Cached webhook public key |
| `EMAIL_PROVIDER` | No (default noop) | `smtp`, `sendgrid`, `postmark`, `noop` |
| `SMTP_HOST` | If SMTP | SMTP server |
| `SMTP_PORT` | If SMTP | SMTP port |
| `SMTP_USER` | If SMTP | SMTP user |
| `SMTP_PASS` | If SMTP | SMTP password |
| `SMTP_FROM` | If SMTP | From address |
| `SENDGRID_API_KEY` | If SendGrid | API key |
| `POSTMARK_API_TOKEN` | If Postmark | API token |
| `ADMIN_EMAIL` | For seeding | First admin email |
| `ADMIN_PASSWORD` | For seeding | First admin password |
| `ADMIN_FULL_NAME` | For seeding | First admin name |
| `NODE_ENV` | No (default development) | `development`, `test`, `production` |
| `TRUST_PROXY` | Behind proxy | `true`/`false` |
| `DISABLE_BACKGROUND_SWEEPS` | Optional | Disable daily sweeps |

#### Frontend (`frontend/.env` from `frontend/.env.example`)
| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_API_ORIGIN` | Yes | Backend API base (e.g., `https://api.staging.example.com`) |

### 4.2 External Services & Integrations
| Service | Purpose | Public HTTPS Required |
|---------|---------|----------------------|
| **AzamPay** | MNO collections (Tanzania) | **YES** — Webhook callbacks |
| **Email (SMTP/SendGrid/Postmark)** | Notifications | No (outbound only) |
| **PostgreSQL** | Database | No (private network) |
| **Blockchain (Polygon Amoy/Hardhat)** | Proof anchoring | No (outbound RPC) |
| **NeST/CRB** | Procurement/Contractor registry | No (outbound only, optional) |
| **OBP** | Open Banking sandbox | No (outbound only) |

### 4.3 Production vs Development
| Aspect | Development | Production/Staging |
|--------|-------------|-------------------|
| `JWT_SECRET` | Can be weak (`ALLOW_INSECURE_JWT_SECRET=true`) | **Must be ≥32 chars unique** |
| `BLOCKCHAIN_PRIVATE_KEY` | Empty (Hardhat defaults) | **Required** |
| `CONTRACT_ADDRESS` | Empty | **Required** |
| `AZAMPAY_MODE` | `sandbox` | `production` |
| `FRONTEND_URL` | `http://localhost:5173` | `https://staging.example.com` |
| `VITE_API_ORIGIN` | `http://localhost:4000` | `https://api.staging.example.com` |
| `DATABASE_URL` | Local Docker (port 5433) | Managed/remote PostgreSQL |
| `STORAGE_PATH` | `./storage` | Persistent volume |
| `NODE_ENV` | `development` | `production` |
| `EMAIL_PROVIDER` | `noop` | Real provider |
| `TRUST_PROXY` | `false` | `true` (behind Nginx) |

---

## 5. Existing Deployment Infrastructure

### 5.1 Docker
- **`docker-compose.yml`:** PostgreSQL 16 only
- **No Dockerfiles** for frontend or backend
- **No multi-service compose** for production

### 5.2 Nginx / Reverse Proxy
- **None configured** — No nginx config, no reverse proxy setup
- Frontend expects to be served at root `/`
- Backend expects to be at `/api/v1/*`

### 5.3 Deployment Scripts
- **`launch-demo.sh`** — Local orchestration only (starts PG, Hardhat, Backend, Frontend)
- **`seed-demo.sh`** — Creates demo accounts via API
- **No staging/production deployment scripts**

### 5.4 Health Checks
| Endpoint | Method | Response |
|----------|--------|----------|
| `/health` | GET | `{ "status": "ok", "service": "contractorproof-api", "check": "liveness" }` |
| `/health/readiness` | GET | `{ "status": "ready", "service": "...", "dependencies": { "database": { "ok": true } } }` |
| `/ops/status` | GET (ADMIN) | Job runner status |

### 5.5 Logging & Monitoring
- **Console logging only** (stdout/stderr)
- **No structured logging** (JSON, log levels)
- **No metrics endpoint** (Prometheus, etc.)
- **No distributed tracing**
- **Request ID middleware** adds `x-request-id` header

---

## 6. External Integrations

### 6.1 AzamPay Integration
**Status:** Sandbox foundation implemented, additive/optional
**Files:**
- `backend/src/integrations/azampay/` — 10 files (config, adapters, HTTP, checksum, callbacks)
- `backend/src/integrations/payment/provider.factory.ts` — Routes webhook to AzamPay or mock
- `backend/src/controllers/paymentWebhook.controller.ts` — Webhook endpoint with signature verification

**Required for Production:**
| Variable | Description |
|----------|-------------|
| `AZAMPAY_MODE=production` | Switch to production endpoints |
| `AZAMPAY_APP_NAME` | Merchant app name |
| `AZAMPAY_CLIENT_ID` | OAuth client ID |
| `AZAMPAY_CLIENT_SECRET` | OAuth client secret |
| `AZAMPAY_AUTHENTICATOR_BASE_URL` | `https://authenticator.azampay.co.tz` |
| `AZAMPAY_CHECKOUT_BASE_URL` | `https://checkout.azampay.co.tz` |
| `AZAMPAY_DISBURSEMENT_BASE_URL` | `https://api-disbursement.azampay.co.tz` |
| `AZAMPAY_CALLBACK_USER` | Callback body user field |
| `AZAMPAY_CALLBACK_PASSWORD` | Callback body password field |
| `AZAMPAY_API_KEY` | Portal X-API-KEY |

**Public HTTPS Required:** **YES** — `/api/v1/payments/webhook` must be publicly accessible for AzamPay callbacks

### 6.2 Payment Webhooks
- **Endpoint:** `POST /api/v1/payments/webhook`
- **Signature Verification:** `x-azampay-signature` header (AzamPay) or `x-mock-signature` (mock)
- **Body Credential Check:** Optional `user`/`password` in callback body

### 6.3 Email Services
- **Interface:** `sendNotificationEmail()` in `backend/src/services/notifications/email.service.ts`
- **Providers:** SMTP, SendGrid, Postmark, noop
- **Templates:** 13 notification types in `backend/src/services/notifications/templates.ts`
- **Current:** `EMAIL_PROVIDER=noop` (no emails sent)

### 6.4 File Storage
- **Current:** Local filesystem (`LocalFilesystemStorageService`)
- **Interface:** `StorageService` — pluggable for MinIO/S3
- **Path:** `STORAGE_PATH` env var (default `./storage`)

### 6.5 Authentication & Security
- **JWT:** Access tokens (Bearer), HS256, configurable secret
- **Passwords:** Argon2id hashing
- **CORS:** `allowedFrontendOrigins()` — strict in production (single `FRONTEND_URL`), permissive in dev
- **Rate Limiting:** None implemented
- **Helmet/CSP:** None

### 6.6 External API Dependencies
| API | Direction | Auth | Required |
|-----|-----------|------|----------|
| AzamPay | Outbound + Inbound (webhook) | OAuth2 + Webhook sig | If collections enabled |
| NeST OCDS | Outbound | None (public) | Optional |
| CRB (sandbox/official) | Outbound | TBD | Optional |
| OBP | Outbound | Consumer key + user/pass | Optional |
| Polygon RPC | Outbound | None (public RPC) | If blockchain enabled |

---

## 7. Security and Deployment Risks

### 7.1 CORS Configuration
**Risk:** Production uses single-origin CORS (`FRONTEND_URL`). If `FRONTEND_URL` is misconfigured, frontend cannot call API.
**Mitigation:** Validate `FRONTEND_URL` matches staging domain exactly.

### 7.2 Authentication/Session
- **Stateless JWT** — no server-side session store
- **Token expiry:** Not explicitly configured in code (depends on `jsonwebtoken` default)
- **Refresh tokens:** Not implemented
- **Risk:** Long-lived tokens if not configured; no revocation mechanism

### 7.3 Secret Management
| Secret | Current Handling | Risk |
|--------|------------------|------|
| `JWT_SECRET` | `.env` file | **High** — must not be committed; no secret manager |
| `BLOCKCHAIN_PRIVATE_KEY` | `.env` file | **High** — production key must be protected |
| `AZAMPAY_CLIENT_SECRET` | `.env` file | **High** — production credentials |
| Database password | `.env` / docker-compose | **Medium** — Docker secrets recommended |
| Email credentials | `.env` file | **Medium** |

### 7.4 Database Exposure
- **Current:** PostgreSQL exposed on host port 5433 via docker-compose
- **Risk:** In staging, must NOT expose 5432/5433 to public internet
- **Mitigation:** Use Docker internal network; restrict to application containers only

### 7.5 File Permissions
- **Storage:** `STORAGE_PATH` written by backend process
- **Risk:** If multiple backend instances, need shared volume (NFS, EFS, or object storage)
- **Current:** Single-instance local filesystem only

### 7.6 Background Workers & Scheduled Jobs
| Job | Schedule | Mechanism | Risk |
|-----|----------|-----------|------|
| Post-handover notification sweep | Every 6 hours (daily dedupe) | `setInterval` + Prisma advisory lock | **Single-instance only** — will run on each replica; no distributed locking beyond DB advisory lock |
| Operational job runner | On-demand (ADMIN) | `runDurableJob()` with PG advisory lock | Safe for multi-instance |

### 7.7 Configuration NOT to Copy to Staging
- **DO NOT** copy `.env` files with real secrets
- **DO NOT** copy `docker-compose.yml` as-is (exposes PG port, uses weak passwords)
- **DO NOT** use `ALLOW_INSECURE_JWT_SECRET=true`
- **DO NOT** use `PAYMENT_PROVIDER=mock` if real payments needed
- **DO NOT** use Hardhat local network (`RPC_URL=localhost:8545`)

---

## 8. Testing and Readiness

### 8.1 TypeScript/Build Status
| Component | Build Status |
|-----------|--------------|
| **Backend** | ✅ **Passes** (`prisma generate && tsc`) |
| **Frontend** | ❌ **Fails** — 4 TypeScript errors in new feature files (`BoqActivityMappingPage.tsx`, `MeasurementEntryPage.tsx`) |
| **Contracts** | Not tested (requires Hardhat node) |

### 8.2 Automated Tests
| Suite | Status |
|-------|--------|
| **Backend (Vitest)** | ⚠️ **Flaky/Failing** — Payment acceptance tests fail with Prisma transaction timeout (5000ms exceeded) and FK constraint violations in test fixtures |
| **Frontend (Vitest)** | ⏱️ **Timeout** — Tests exceed 120s (likely async rendering issues) |
| **Contracts (Hardhat)** | Not run |

### 8.3 Database Migration Checks
- **58 migrations** — all additive, no down migrations
- **Check constraints** present — require careful migration deployment
- **`prisma migrate deploy`** works on clean DB (tested in CI contexts per docs)

### 8.4 Known Blockers to Deployment
1. **Frontend TypeScript build fails** — 4 errors in new site-operations/BOQ features
2. **No Dockerfiles** for frontend/backend
3. **No nginx/reverse proxy config**
4. **No CI/CD pipeline**
5. **No production Docker Compose** (multi-service)
5. **Backend tests flaky** — transaction timeout issues
6. **No secret management** strategy
7. **No log aggregation/monitoring**
8. **Single-instance background job** (post-handover sweep)
9. **No SSL/TLS termination** configured
10. **No backup strategy** implemented

### 8.5 Recommended Staging Verification Tests
1. `npm run build` passes for both frontend and backend
2. `prisma migrate deploy` on clean staging DB
3. Health endpoints return 200 (`/health`, `/health/readiness`)
4. Frontend loads and can authenticate against backend
5. CRUD operations work (projects, contractors, evidence)
6. File upload/download works (evidence)
7. Webhook endpoint accessible via public HTTPS (AzamPay)
8. Email notifications send (with real provider)
9. Background sweep runs without error
10. JWT auth works across browser sessions

---

## 9. Recommended DigitalOcean Architecture

### 9.1 Server Topology
```
┌─────────────────────────────────────────────────────────────┐
│                    DigitalOcean VPC                         │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐  │
│  │   Nginx      │    │   Backend    │    │  PostgreSQL  │  │
│  │  (SSL Term)  │───▶│  (Node.js)   │───▶│   (Managed)  │  │
│  │  Port 80/443 │    │  Port 4000   │    │  Port 5432   │  │
│  └──────────────┘    └──────────────┘    └──────────────┘  │
│         │                   │                    ▲          │
│         │                   │                    │          │
│         ▼                   ▼                    │          │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐  │
│  │   Frontend   │    │   Storage    │    │   Redis*     │  │
│  │  (Static)    │    │  (Volume)    │    │  (Optional)  │  │
│  └──────────────┘    └──────────────┘    └──────────────┘  │
└─────────────────────────────────────────────────────────────┘
```
*Redis optional — for future session/cache, not currently required

### 9.2 Components
| Component | Specification |
|-----------|---------------|
| **OS** | Ubuntu 22.04 LTS or 24.04 LTS |
| **Docker** | 24+ with Compose v2 |
| **Nginx** | 1.24+ (SSL termination, static files, proxy) |
| **PostgreSQL** | **DigitalOcean Managed Databases** (recommended) — PostgreSQL 16, automated backups, private networking |
| **Volumes** | Block storage for `STORAGE_PATH` (evidence files) |
| **SSL** | Let's Encrypt via Certbot (auto-renewal) |
| **Domain** | `staging.contractorproof.example.com` (frontend), `api.staging.contractorproof.example.com` (backend) |

### 9.3 Docker Compose (Production/Staging)
```yaml
# docker-compose.staging.yml
services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    ports: ["4000:4000"]
    environment:
      - NODE_ENV=production
      - DATABASE_URL=postgresql://user:pass@db-host:5432/contractorproof
      - JWT_SECRET=${JWT_SECRET}
      - FRONTEND_URL=https://staging.example.com
      - STORAGE_PATH=/app/storage
      - TRUST_PROXY=true
      - EMAIL_PROVIDER=smtp
      # ... other vars
    volumes:
      - storage:/app/storage
    depends_on:
      - db
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:4000/health/readiness"]
      interval: 30s
      timeout: 10s
      retries: 3

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    ports: ["3000:80"]  # Nginx inside container
    environment:
      - VITE_API_ORIGIN=https://api.staging.example.com
    depends_on:
      - backend
    restart: unless-stopped

  nginx:
    image: nginx:alpine
    ports: ["80:80", "443:443"]
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - certbot/www:/var/www/certbot:ro
      - certbot/conf:/etc/letsencrypt:ro
    depends_on:
      - frontend
      - backend
    restart: unless-stopped

  certbot:
    image: certbot/certbot
    volumes:
      - certbot/www:/var/www/certbot
      - certbot/conf:/etc/letsencrypt
    entrypoint: "/bin/sh -c 'trap exit TERM; while :; do certbot renew; sleep 12h & wait $${!}; done'"

volumes:
  storage:
  certbot:
```

### 9.4 Staging/Production Separation
| Environment | Domain | Database | Secrets |
|-------------|--------|----------|---------|
| **Staging** | `staging.example.com` | DO Managed DB (dev pool) | DO App Platform secrets / Vault |
| **Production** | `app.example.com` | DO Managed DB (prod pool) | DO App Platform secrets / Vault |

### 9.5 Automated Backups
- **Database:** DO Managed DB — daily automated backups (7-day retention), point-in-time recovery
- **File Storage:** Block storage snapshots (daily) or rsync to Spaces
- **Application:** Git-based — redeploy from `main` tag

### 9.6 GitHub-Based Deployment
1. **GitHub Actions** workflow on push to `main` (or `staging` branch)
2. Build Docker images → push to GHCR/DO Container Registry
3. SSH to VPS → `docker compose pull && docker compose up -d`
4. Run `prisma migrate deploy` in backend container
5. Health check verification

---

## 10. Final Assessment

### 10.1 Current Deployment Readiness: **NOT READY**

### 10.2 Exact Blockers
| # | Blocker | Severity | Effort |
|---|---------|----------|--------|
| 1 | Frontend TypeScript build fails (4 errors) | **Critical** | Low (fix types) |
| 2 | No Dockerfiles for frontend/backend | **Critical** | Medium |
| 3 | No nginx/reverse proxy configuration | **Critical** | Medium |
| 4 | No CI/CD pipeline (GitHub Actions) | **Critical** | Medium |
| 5 | No production Docker Compose | **Critical** | Medium |
| 6 | Backend tests flaky (transaction timeouts) | High | Medium |
| 7 | No secret management strategy | High | Medium |
| 8 | No log aggregation/monitoring | High | Medium |
| 9 | Single-instance background job design | Medium | Low (document) |
| 10 | No SSL/TLS termination | Medium | Low (Certbot) |
| 11 | No backup strategy implemented | Medium | Low (DO Managed DB) |
| 12 | Email provider not configured | Low | Low |
| 13 | No rate limiting / CSP / Helmet | Low | Low |

### 10.3 Recommended Server Specifications (Staging)
| Resource | Specification |
|----------|---------------|
| **CPU** | 2 vCPU (shared) |
| **RAM** | 4 GB |
| **Disk** | 50 GB SSD (OS + Docker) + 20 GB Block Storage (evidence) |
| **Network** | 1 Gbps, public IPv4, VPC private networking |
| **OS** | Ubuntu 22.04/24.04 LTS |
| **Managed DB** | DO PostgreSQL 16 — 1 vCPU, 2 GB RAM, 10 GB disk (dev pool) |

### 10.4 Estimated Resource Requirements
| Component | CPU | RAM | Disk |
|-----------|-----|-----|------|
| Nginx | 0.1 vCPU | 64 MB | 100 MB |
| Backend (Node.js) | 0.5 vCPU | 512 MB | 500 MB |
| Frontend (Nginx static) | 0.1 vCPU | 64 MB | 200 MB |
| PostgreSQL (Managed) | External | External | External |
| **Total (VPS)** | **~1 vCPU** | **~1 GB** | **~2 GB** |
| **Recommended VPS** | **2 vCPU** | **4 GB** | **50 GB** |

### 10.5 Proposed Deployment Architecture
```
GitHub (main) ──▶ GitHub Actions ──▶ Build & Push Images
                                    │
                                    ▼
                          DigitalOcean VPS (Ubuntu)
                          ┌─────────────────────────┐
                          │ docker-compose.yml      │
                          │  ├─ nginx (80/443)      │
                          │  ├─ backend:4000        │
                          │  └─ frontend:80         │
                          └─────────────────────────┘
                                    │
                    ┌───────────────┼───────────────┐
                    ▼               ▼               ▼
            DO Managed PG      Block Storage    Let's Encrypt
            (Private Network)  (Evidence files) (SSL Certs)
```

### 10.6 Step-by-Step Deployment Sequence

#### Phase 1: Code Preparation (Local)
1. Fix frontend TypeScript errors (`BoqActivityMappingPage.tsx`, `MeasurementEntryPage.tsx`)
2. Create `backend/Dockerfile` (multi-stage: builder → runner)
3. Create `frontend/Dockerfile` (multi-stage: build → nginx static)
4. Create `docker-compose.staging.yml`
5. Create `nginx/nginx.conf` + `nginx/conf.d/app.conf`
6. Create `.github/workflows/deploy-staging.yml`
7. Commit and push to `main`

#### Phase 2: Infrastructure Provisioning (DigitalOcean)
1. Create VPC network
2. Create Managed PostgreSQL 16 database (private network)
3. Create Block Storage volume for evidence files
4. Create Droplet (2 vCPU, 4 GB RAM, Ubuntu 24.04)
5. Configure DNS: `staging.example.com` + `api.staging.example.com` → Droplet IP
6. SSH hardening (key-only, fail2ban, ufw)

#### Phase 3: Server Bootstrap
```bash
# On Droplet
apt update && apt install -y docker.io docker-compose-plugin nginx certbot
usermod -aG docker $USER
# Mount block storage to /mnt/evidence
# Configure docker-compose.staging.yml with volume mount
```

#### Phase 4: Secrets Configuration
1. Store secrets in GitHub Environments (staging) or DO App Platform
2. Required: `JWT_SECRET`, `DATABASE_URL`, `BLOCKCHAIN_PRIVATE_KEY`, `CONTRACT_ADDRESS`, `CHAIN_ID`, `FRONTEND_URL`, `VITE_API_ORIGIN`, email credentials, AzamPay credentials (if enabled)

#### Phase 5: First Deployment
1. Trigger GitHub Actions workflow (push to `main` or manual)
2. Verify images built and pushed
3. Workflow SSHs to Droplet, runs `docker compose pull && docker compose up -d`
4. Run `docker compose exec backend npx prisma migrate deploy`
5. Run `docker compose exec backend npm run prisma:seed` (if ADMIN_EMAIL set)
6. Verify health endpoints

#### Phase 6: Verification
1. Frontend loads at `https://staging.example.com`
2. API responds at `https://api.staging.example.com/health`
3. Authentication works (login, JWT)
4. File upload/download works
5. Webhook endpoint accessible: `https://api.staging.example.com/api/v1/payments/webhook`
6. Email notifications send
7. Background sweep runs (check logs)

#### Phase 7: Ongoing Operations
- Automated daily DB backups (DO Managed)
- Weekly block storage snapshots
- Certbot auto-renewal
- Deploy on merge to `main`

### 10.7 Files to Create/Modify Later

#### New Files Required
| File | Purpose |
|------|---------|
| `backend/Dockerfile` | Multi-stage backend image |
| `frontend/Dockerfile` | Multi-stage frontend image |
| `docker-compose.staging.yml` | Staging service orchestration |
| `nginx/nginx.conf` | Main nginx config |
| `nginx/conf.d/app.conf` | Site config (proxy, static, SSL) |
| `.github/workflows/deploy-staging.yml` | CI/CD pipeline |
| `.env.staging.example` | Staging env template |

#### Files to Modify
| File | Changes |
|------|---------|
| `backend/src/config/env.ts` | Validate `TRUST_PROXY=true` handling |
| `frontend/vite.config.ts` | Ensure build outputs to `dist/` for nginx |
| `backend/prisma/schema.prisma` | Verify no dev-only models |
| `docker-compose.yml` | Keep for local dev only; don't use in staging |
| `launch-demo.sh` | Keep for local dev only |
| `docs/DEVELOPMENT.md` | Add staging deployment docs |

---

## Appendix: Key File References

| Category | File |
|----------|------|
| Backend entry | `backend/src/server.ts` |
| Backend config | `backend/src/config/env.ts`, `backend/src/config/secrets.ts`, `backend/src/config/cors.ts` |
| Frontend build | `frontend/vite.config.ts`, `frontend/package.json` |
| Database schema | `backend/prisma/schema.prisma` |
| Migrations | `backend/prisma/migrations/*` |
| Health checks | `backend/src/controllers/health.controller.ts` |
| Auth middleware | `backend/src/middleware/authenticate.ts` |
| API routes | `backend/src/routes/index.ts` |
| AzamPay webhook | `backend/src/controllers/paymentWebhook.controller.ts` |
| Background jobs | `backend/src/services/post-handover/sweep.service.ts`, `backend/src/services/ops/job-runner.service.ts` |
| Storage | `backend/src/services/storage/LocalFilesystemStorageService.ts` |
| Email templates | `backend/src/services/notifications/templates.ts` |
| Local orchestration | `launch-demo.sh`, `seed-demo.sh` |

---

**End of Report**