# GitHub Actions Staging Deployment Configuration

This document lists all required GitHub Environment variables and secrets for the staging deployment workflow (`.github/workflows/deploy-staging.yml`).

## Required GitHub Environment Variables (`vars.*`)

These must be configured in the **staging** environment on GitHub (Settings → Environments → staging → Environment variables).

| Variable | Description | Example |
|----------|-------------|---------|
| `STAGING_API_ORIGIN` | Backend API origin used at frontend build time (VITE_API_ORIGIN) | `https://staging.contractorproof.example.com` |
| `STAGING_FRONTEND_URL` | Frontend URL for CORS and redirects | `https://staging.contractorproof.example.com` |
| `STAGING_HOSTNAME` | Staging server hostname for Nginx and deployment URL | `staging.contractorproof.example.com` |

## Required GitHub Secrets (`secrets.*`)

These must be configured in the **staging** environment on GitHub (Settings → Environments → staging → Secrets).

### Infrastructure Secrets

| Secret | Description | Example |
|--------|-------------|---------|
| `STAGING_SERVER_HOST` | Staging server IP or hostname for SSH deployment | `192.0.2.1` or `staging-server.example.com` |
| `STAGING_SERVER_USER` | SSH username for deployment | `ubuntu` |
| `STAGING_SSH_PRIVATE_KEY` | Private SSH key for deployment (OpenSSH format) | `-----BEGIN OPENSSH PRIVATE KEY-----...` |

### Application Secrets

| Secret | Description | Example |
|--------|-------------|---------|
| `STAGING_DATABASE_URL` | PostgreSQL connection string for staging | `postgresql://user:pass@host:5432/db?schema=public` |
| `STAGING_JWT_SECRET` | JWT signing secret (min 32 chars, generate with `openssl rand -base64 32`) | `a1b2c3d4e5f6...` |

### Optional/Feature-Specific Secrets

| Secret | Description | Required |
|--------|-------------|----------|
| `STAGING_RPC_URL` | Ethereum-compatible RPC URL for blockchain features | No (only if blockchain enabled) |
| `STAGING_BLOCKCHAIN_PRIVATE_KEY` | Private key for contract interactions (staging-only key) | No |
| `STAGING_CONTRACT_ADDRESS` | Deployed contract address on target network | No |
| `STAGING_CHAIN_ID` | Chain ID (e.g., 11155111 for Sepolia) | No |

## Required GitHub Permissions

The workflow requires the following permissions (configured at the top of the workflow file):

```yaml
permissions:
  contents: read
  packages: write
  id-token: write
```

- `contents: read` - Checkout code
- `packages: write` - Push Docker images to GHCR
- `id-token: write` - OIDC token for potential cloud auth (not currently used but reserved)

## Required GitHub Environment

The workflow uses the `staging` environment:
- Configured at: Settings → Environments → staging
- Must have the above variables and secrets configured
- The workflow references `environment: staging` in the deploy job
- Deployment URL is set to `https://${{ vars.STAGING_HOSTNAME }}`

## Branch/Trigger Conditions

The workflow runs on:
1. **Manual trigger** (`workflow_dispatch`) - with inputs:
   - `environment` (required): `staging`
   - `branch` (required, default: `staging`): Branch to deploy
   - `skip_tests` (optional, default: `false`): Skip test execution
2. **Push to `staging` branch** - automatic deployment

Branch protection rules should be configured on GitHub for the `staging` branch to require:
- Pull request reviews
- Status checks (CI pipeline)
- Linear history

## Container Registry

Images are pushed to GitHub Container Registry (GHCR):
- Backend: `ghcr.io/<owner>/<repo>-backend:<sha>` and `:staging-latest`
- Frontend: `ghcr.io/<owner>/<repo>-frontend:<sha>` and `:staging-latest`

The `GITHUB_TOKEN` is used for authentication (automatically provided).

## Deployment Process

1. **Build Backend Job**: Checkout → Setup Node → Install → Prisma Generate → Lint → Test → Build → Docker Build → Push to GHCR
2. **Build Frontend Job**: Checkout → Setup Node → Install → Lint → Test → Build (with `VITE_API_ORIGIN`) → Docker Build → Push to GHCR
3. **Deploy Staging Job**: 
   - Create `.env.staging` from secrets/vars
   - Configure SSH with `STAGING_SSH_PRIVATE_KEY`
   - Copy compose file, nginx config, and deploy script to server
   - Execute deploy script on server (pull images, update compose, restart containers)
4. **Health Check**: Poll `/health` endpoint up to 10 times
5. **Post-deployment Verification**: Check frontend loads and API proxy works

## Rollback Job

The rollback job (`rollback-staging`) is disabled by default (`if: false`). To enable:
- Change `if: false` to `if: github.event_name == 'workflow_dispatch'` 
- Trigger manually from Actions tab
- Rolls back to previous image tags on the server

## Notes

- **AzamPay**: Hardcoded to `sandbox` mode in the workflow
- **Email**: Hardcoded to `console` provider in the workflow
- **SSL/TLS**: The workflow assumes HTTPS is already configured on the staging server (Let's Encrypt certificates in `/etc/nginx/certs/`)
- **Database**: Uses external PostgreSQL (not containerized)
- **Storage**: Uses named Docker volume `contractorproof-staging-storage` for evidence files