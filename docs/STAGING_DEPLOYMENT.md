# ContractorProof Staging Deployment Guide

This document describes how to prepare, build, deploy, and operate ContractorProof in a Docker-based staging environment on DigitalOcean.

## Table of Contents

1. [Local Docker Staging Preparation](#1-local-docker-staging-preparation)
2. [Required Environment Variables](#2-required-environment-variables)
3. [Building Images](#3-building-images)
4. [Starting and Stopping Services](#4-starting-and-stopping-services)
5. [Running Prisma Migrations Manually](#5-running-prisma-migrations-manually)
6. [Checking Health Endpoints](#6-checking-health-endpoints)
7. [Inspecting Logs](#7-inspecting-logs)
8. [Persistent Evidence Storage](#8-persistent-evidence-storage)
9. [HTTPS Setup](#9-https-setup)
10. [GitHub Actions Configuration](#10-github-actions-configuration)
11. [DigitalOcean Server Prerequisites](#11-digitalocean-server-prerequisites)
12. [Deployment Rollback Procedure](#12-deployment-rollback-procedure)
13. [Known Limitations](#13-known-limitations)

---

## 1. Local Docker Staging Preparation

### Prerequisites

- Docker 24+ and Docker Compose 2.20+
- Node.js 20+ (for local builds)
- Access to a PostgreSQL 16 database (external, not containerized)
- Git repository cloned locally

### Directory Structure

```
contractorproof/
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   └── ...
├── frontend/
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── ...
├── nginx/
│   ├── nginx.conf
│   └── conf.d/
│       └── staging.conf
├── docker-compose.yml              # Local development (PostgreSQL included)
├── docker-compose.staging.yml      # Staging (external PostgreSQL)
├── .env.staging.example            # Template for staging environment
├── .env.staging                    # Actual staging secrets (DO NOT COMMIT)
└── .github/workflows/
    └── deploy-staging.yml
```

### Quick Start (Local Validation)

```bash
# 1. Copy environment template
cp .env.staging.example .env.staging

# 2. Edit .env.staging with your values (see Section 2)
# Required: DATABASE_URL, JWT_SECRET, FRONTEND_URL, VITE_API_ORIGIN

# 3. Build images
docker compose -f docker-compose.staging.yml build

# 4. Start services
docker compose -f docker-compose.staging.yml up -d

# 5. Verify deployment
curl http://localhost/health
curl http://localhost/api/v1/health
```

---

## 2. Required Environment Variables

Create `.env.staging` from `.env.staging.example` and fill in all values.

### Required Variables

| Variable | Description | Example |
|---|---|---|
| `DATABASE_URL` | External PostgreSQL connection string | `postgresql://user:pass@host:5432/db` |
| `JWT_SECRET` | Secret for JWT signing (32+ chars) | `openssl rand -base64 32` |
| `FRONTEND_URL` | Public frontend URL for CORS | `https://staging.example.com` |
| `VITE_API_ORIGIN` | API origin for frontend build | `https://staging.example.com` |

### Strongly Recommended

| Variable | Description | Default |
|---|---|---|
| `STAGING_HOSTNAME` | Hostname for Nginx server_name | `staging.example.com` |
| `PAYMENT_PROVIDER` | Payment integration | `azampay` |
| `AZAMPAY_MODE` | **Must be `sandbox` for staging** | `sandbox` |
| `EMAIL_PROVIDER` | Email delivery method | `console` |

### Optional / Feature-Specific

| Variable | Description |
|---|---|
| `RPC_URL` | Ethereum RPC endpoint (if using blockchain) |
| `BLOCKCHAIN_PRIVATE_KEY` | Contract interaction key (staging only) |
| `CONTRACT_ADDRESS` | Deployed contract address |
| `CHAIN_ID` | Network chain ID |
| `CLAMAV_HOST` | ClamAV daemon host (for malware scanning) |
| `CLAMAV_PORT` | ClamAV daemon port |
| `LOG_LEVEL` | Application log level (`info`, `debug`, `warn`) |

### Security Notes

- **Never commit `.env.staging` to Git**
- Use `openssl rand -base64 32` to generate `JWT_SECRET`
- Keep `AZAMPAY_MODE=sandbox` — never use live credentials in staging
- Store secrets in GitHub Environment secrets for CI/CD, not in repo

---

## 3. Building Images

### Local Build

```bash
# Build all services
docker compose -f docker-compose.staging.yml build

# Build specific service
docker compose -f docker-compose.staging.yml build backend
docker compose -f docker-compose.staging.yml build frontend

# Build with no cache
docker compose -f docker-compose.staging.yml build --no-cache
```

### Build Arguments

The frontend build accepts `VITE_API_ORIGIN` as a build argument:

```bash
docker compose -f docker-compose.staging.yml build \
  --build-arg VITE_API_ORIGIN=https://staging.example.com frontend
```

### Multi-Platform Build (for DigitalOcean ARM64)

```bash
docker buildx create --use --name multiarch
docker buildx build --platform linux/amd64,linux/arm64 \
  -t ghcr.io/owner/contractorproof-backend:staging-latest \
  -f backend/Dockerfile ./backend --push
```

---

## 4. Starting and Stopping Services

### Start Services

```bash
# Start in detached mode
docker compose -f docker-compose.staging.yml up -d

# Start with logs visible
docker compose -f docker-compose.staging.yml up

# Start specific service
docker compose -f docker-compose.staging.yml up -d backend
```

### Stop Services

```bash
# Stop and remove containers (preserves volumes)
docker compose -f docker-compose.staging.yml down

# Stop and remove containers + volumes (DATA LOSS!)
docker compose -f docker-compose.staging.yml down -v

# Stop only (preserves containers)
docker compose -f docker-compose.staging.yml stop
```

### Restart Services

```bash
# Restart all
docker compose -f docker-compose.staging.yml restart

# Restart specific service
docker compose -f docker-compose.staging.yml restart backend
```

---

## 5. Running Prisma Migrations Manually

**Migrations are NOT run automatically on container startup.** Run them manually after deployment.

### Option 1: Using Docker Compose (Recommended)

```bash
# Run migrations against the staging database
docker compose -f docker-compose.staging.yml run --rm backend \
  npx prisma migrate deploy
```

### Option 2: Using Local Node.js

```bash
cd backend
DATABASE_URL="postgresql://..." npx prisma migrate deploy
```

### Option 3: Generate Client Only (No Migrations)

```bash
docker compose -f docker-compose.staging.yml run --rm backend \
  npx prisma generate
```

### Migration Status

```bash
# Check migration status
docker compose -f docker-compose.staging.yml run --rm backend \
  npx prisma migrate status
```

### Creating New Migrations (Development Only)

```bash
# Only run locally during development
cd backend
npx prisma migrate dev --name migration_name
```

---

## 6. Checking Health Endpoints

### Application Health

```bash
# Frontend (via Nginx)
curl -f http://localhost/health

# Backend direct (internal)
curl -f http://localhost:4000/health

# Backend via Nginx proxy
curl -f http://localhost/api/v1/health
```

### Readiness Check (if implemented)

```bash
curl -f http://localhost/health/readiness
```

### Expected Responses

**Frontend health** (`/health` via Nginx → frontend container):
```
healthy
```

**Backend health** (`/health` direct or via `/api/v1/health`):
```json
{
  "status": "ok",
  "service": "contractorproof-api"
}
```

### Docker Health Checks

```bash
# Check container health status
docker compose -f docker-compose.staging.yml ps

# Detailed health check output
docker inspect contractorproof-backend-staging --format='{{json .State.Health}}' | jq
docker inspect contractorproof-frontend-staging --format='{{json .State.Health}}' | jq
docker inspect contractorproof-nginx-staging --format='{{json .State.Health}}' | jq
```

---

## 7. Inspecting Logs

### All Services

```bash
# Follow logs for all services
docker compose -f docker-compose.staging.yml logs -f

# Last 100 lines
docker compose -f docker-compose.staging.yml logs --tail=100
```

### Specific Service

```bash
# Backend logs
docker compose -f docker-compose.staging.yml logs -f backend

# Frontend (nginx) logs
docker compose -f docker-compose.staging.yml logs -f frontend

# Nginx proxy logs
docker compose -f docker-compose.staging.yml logs -f nginx
```

### Filter Logs

```bash
# Error logs only
docker compose -f docker-compose.staging.yml logs backend 2>&1 | grep -i error

# Follow with timestamps
docker compose -f docker-compose.staging.yml logs -f -t backend
```

### Access Logs (Nginx)

```bash
# Access logs
docker exec contractorproof-nginx-staging tail -f /var/log/nginx/access.log

# Error logs
docker exec contractorproof-nginx-staging tail -f /var/log/nginx/error.log
```

---

## 8. Persistent Evidence Storage

Evidence files are stored in the `contractorproof_storage` volume, mounted at `/app/storage` in the backend container.

### Volume Management

```bash
# List volumes
docker volume ls | grep contractorproof

# Inspect volume
docker volume inspect contractorproof-staging-storage

# Backup volume
docker run --rm -v contractorproof-staging-storage:/data -v $(pwd):/backup \
  alpine tar czf /backup/storage-backup-$(date +%Y%m%d).tar.gz -C /data .

# Restore volume
docker run --rm -v contractorproof-staging-storage:/data -v $(pwd):/backup \
  alpine tar xzf /backup/storage-backup-20240115.tar.gz -C /data
```

### Host-Mounted Alternative

To use a host directory instead of a named volume, edit `docker-compose.staging.yml`:

```yaml
volumes:
  - /opt/contractorproof/storage:/app/storage  # Host path
```

### File Permissions

The backend container runs as user `nodejs` (UID 1001). Ensure the storage directory is writable:

```bash
# On host (if using host mount)
sudo chown -R 1001:1001 /opt/contractorproof/storage
```

---

## 9. HTTPS Setup

### HTTP Bootstrap (Current Default)

The staging configuration starts with HTTP on port 80. This allows Let's Encrypt validation.

### Let's Encrypt Certificate Generation

**Prerequisites:**
- Domain name pointing to the DigitalOcean VPS IP
- Port 80 accessible from internet
- `STAGING_HOSTNAME` set in `.env.staging`

**Using Certbot (Recommended):**

```bash
# On the DigitalOcean server
sudo apt update && sudo apt install -y certbot

# Obtain certificates (standalone mode - stops nginx temporarily)
sudo certbot certonly --standalone \
  -d staging.example.com \
  --email admin@example.com \
  --agree-tos --non-interactive

# Certificates will be at:
# /etc/letsencrypt/live/staging.example.com/fullchain.pem
# /etc/letsencrypt/live/staging.example.com/privkey.pem
```

**Using Certbot with Nginx (Alternative):**

```bash
# Keep nginx running, use webroot
sudo certbot certonly --webroot \
  -w /var/www/certbot \
  -d staging.example.com \
  --email admin@example.com \
  --agree-tos --non-interactive
```

### Activate HTTPS in Nginx

1. Copy certificates to nginx certs directory:
```bash
mkdir -p nginx/certs
sudo cp /etc/letsencrypt/live/staging.example.com/fullchain.pem nginx/certs/
sudo cp /etc/letsencrypt/live/staging.example.com/privkey.pem nginx/certs/
sudo cp /etc/letsencrypt/live/staging.example.com/chain.pem nginx/certs/
sudo chown -R $USER:$USER nginx/certs/
```

2. Uncomment the HTTPS server block in `nginx/conf.d/staging.conf`

3. Uncomment the HTTP-to-HTTPS redirect block

4. Reload Nginx:
```bash
docker compose -f docker-compose.staging.yml restart nginx
```

### Auto-Renewal

```bash
# Test renewal
sudo certbot renew --dry-run

# Add to crontab (runs twice daily)
echo "0 */12 * * * root certbot renew --quiet --deploy-hook 'docker compose -f /home/user/contractorproof-staging/docker-compose.staging.yml restart nginx'" | sudo tee /etc/cron.d/certbot-renewal
```

---

## 10. GitHub Actions Configuration

### Required Repository Secrets

Configure these in **Settings → Secrets and variables → Actions**:

| Secret | Description |
|---|---|
| `STAGING_DATABASE_URL` | PostgreSQL connection string |
| `STAGING_JWT_SECRET` | JWT signing secret |
| `STAGING_RPC_URL` | Ethereum RPC URL (optional) |
| `STAGING_BLOCKCHAIN_PRIVATE_KEY` | Staging wallet private key (optional) |
| `STAGING_CONTRACT_ADDRESS` | Deployed contract address (optional) |
| `STAGING_CHAIN_ID` | Network chain ID (optional) |
| `STAGING_SSH_PRIVATE_KEY` | SSH private key for server access |
| `STAGING_SERVER_HOST` | DigitalOcean VPS IP or hostname |
| `STAGING_SERVER_USER` | SSH user (e.g., `root` or `ubuntu`) |

### Required Repository Variables

Configure these in **Settings → Secrets and variables → Actions → Variables**:

| Variable | Description |
|---|---|
| `STAGING_HOSTNAME` | Staging domain (e.g., `staging.example.com`) |
| `STAGING_FRONTEND_URL` | Full frontend URL (e.g., `https://staging.example.com`) |
| `STAGING_API_ORIGIN` | API origin for frontend build (e.g., `https://staging.example.com`) |

### Required Environments

Create a **staging** environment in **Settings → Environments**:
- Add protection rules (required reviewers)
- Set deployment branch policy to `staging` branch only

### Branch Strategy

```
main (protected)
  ├── staging (protected, auto-deploy on push)
  └── feature/* (short-lived, PR to staging)
```

**Recommended:**
1. Create `staging` branch from `main`
2. Protect `staging` branch (require PR reviews, status checks)
3. Configure GitHub Environment `staging` to only allow `staging` branch
4. Deploy by merging PRs to `staging` or manual workflow dispatch

### Manual Deployment

```bash
# Trigger via GitHub CLI
gh workflow run deploy-staging.yml \
  -f branch=staging \
  -f environment=staging

# Or with skip tests (emergency only)
gh workflow run deploy-staging.yml \
  -f branch=staging \
  -f skip_tests=true
```

---

## 11. DigitalOcean Server Prerequisites

### Server Specifications (Minimum)

| Resource | Minimum | Recommended |
|---|---|---|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB | 8 GB |
| Disk | 50 GB SSD | 100 GB SSD |
| OS | Ubuntu 24.04 LTS | Ubuntu 24.04 LTS |

### Initial Server Setup

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker

# Install Docker Compose (v2 plugin)
sudo apt install -y docker-compose-plugin

# Verify installation
docker --version
docker compose version

# Create deployment directory
mkdir -p ~/contractorproof-staging
cd ~/contractorproof-staging

# Configure firewall
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw enable
```

### PostgreSQL (External)

The staging environment uses an **external PostgreSQL database**. Options:

1. **DigitalOcean Managed Databases** (Recommended)
   - Create PostgreSQL 16 cluster
   - Enable SSL mode `require`
   - Add VPC network for private connectivity
   - Use connection pooling (PgBouncer) for production

2. **Self-Hosted PostgreSQL** (on separate VPS)
   - Install PostgreSQL 16
   - Configure `postgresql.conf` for connections
   - Set up firewall to allow only application server

3. **Connection String Format**
   ```
   postgresql://username:password@host:port/database?sslmode=require
   ```

### SSL/TLS for Database

Ensure the managed database or self-hosted PostgreSQL uses SSL. The `DATABASE_URL` should include `?sslmode=require`.

---

## 12. Deployment Rollback Procedure

### Automatic Rollback (GitHub Actions)

If health checks fail after deployment, the workflow will fail. Manual rollback required.

### Manual Rollback via GitHub Actions

```bash
# Enable rollback job in workflow (set if: true temporarily)
# Then trigger:
gh workflow run deploy-staging.yml \
  -f branch=staging \
  -f environment=staging
  # The rollback job will use previous image tags
```

### Manual Rollback on Server

```bash
ssh user@staging-server
cd ~/contractorproof-staging

# List available images
docker images | grep contractorproof

# Note the previous image tags (not latest)
# Example: ghcr.io/owner/contractorproof-backend:abc1234

# Update docker-compose.staging.yml with previous tags
sed -i 's|image: .*backend.*|image: ghcr.io/owner/contractorproof-backend:PREVIOUS_SHA|' docker-compose.staging.yml
sed -i 's|image: .*frontend.*|image: ghcr.io/owner/contractorproof-frontend:PREVIOUS_SHA|' docker-compose.staging.yml

# Restart with previous images
docker compose -f docker-compose.staging.yml down --remove-orphans
docker compose -f docker-compose.staging.yml up -d

# Verify
curl -f http://localhost/health
curl -f http://localhost/api/v1/health
```

### Database Rollback

**⚠️ Database migrations are one-way.** If a migration causes issues:

1. Restore database from backup (Point-in-Time Recovery on managed DB)
2. Deploy previous application version compatible with restored schema
3. Never run `prisma migrate reset` on staging/production

---

## 13. Known Limitations

| Limitation | Impact | Mitigation |
|---|---|---|
| **No automated migrations** | Manual step required after deploy | Document in deployment checklist |
| **Single replica** | No zero-downtime deploy | Use rolling updates; plan maintenance windows |
| **No CDN** | Static assets served from origin | Add Cloudflare/CDN in front of Nginx for production |
| **No centralized logging** | Logs only on container host | Add Loki/Grafana or Datadog for production |
| **No metrics collection** | No Prometheus/Grafana | Add `prometheus-node-exporter` and app metrics |
| **Self-signed certs not supported** | Requires real domain for HTTPS | Use Let's Encrypt with real domain |
| **ClamAV not containerized** | Malware scanning requires external daemon | Run ClamAV as separate service or use managed scanning |
| **Blockchain features optional** | Requires RPC endpoint and contract | Disable if not needed (`ENABLE_BLOCKCHAIN_FEATURES=false`) |
| **Email provider console** | Emails only logged, not sent | Configure SendGrid/SMTP for real email testing |
| **No backup automation** | Volume backup is manual | Implement automated volume snapshots |

---

## Quick Reference Commands

```bash
# Build and start
docker compose -f docker-compose.staging.yml build && docker compose -f docker-compose.staging.yml up -d

# Check status
docker compose -f docker-compose.staging.yml ps

# View logs
docker compose -f docker-compose.staging.yml logs -f backend

# Run migrations
docker compose -f docker-compose.staging.yml run --rm backend npx prisma migrate deploy

# Health checks
curl http://localhost/health && curl http://localhost/api/v1/health

# Stop
docker compose -f docker-compose.staging.yml down

# Backup storage
docker run --rm -v contractorproof-staging-storage:/data -v $(pwd):/backup alpine tar czf /backup/storage-$(date +%Y%m%d).tar.gz -C /data .

# Rollback (on server)
cd ~/contractorproof-staging && ./rollback.sh PREVIOUS_SHA
```

---

## Support

For issues with this deployment guide:
1. Check container logs: `docker compose -f docker-compose.staging.yml logs`
2. Verify environment variables: `docker compose -f docker-compose.staging.yml config`
3. Check network connectivity: `docker exec contractorproof-backend-staging wget -qO- http://frontend/health`
4. Review GitHub Actions workflow logs for CI/CD issues

---

*Last updated: 2026-11-24*
*Version: 1.0 (Phase 3 Staging Infrastructure)*