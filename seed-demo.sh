#!/usr/bin/env bash
set -euo pipefail

# ContractorProof Demo Account Seed Script
# Creates fictional demo accounts for local demonstration.
# Safe to run multiple times - uses unique emails each run.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

API_URL="http://localhost:4000/api/v1"

log_info() { echo -e "${BLUE}[INFO]${NC} $*"; }
log_success() { echo -e "${GREEN}[OK]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }

# Generate unique suffix for this demo run
SUFFIX=$(date +%s)

# Create a demo account
create_account() {
    local email=$1
    local password=$2
    local full_name=$3
    local role=$4
    local crb_number=${5:-}

    local data="{\"email\":\"$email\",\"password\":\"$password\",\"fullName\":\"$full_name\",\"role\":\"$role\""
    if [[ -n "$crb_number" ]]; then
        data="$data,\"crbRegistrationNumber\":\"$crb_number\""
    fi
    data="$data}"

    response=$(curl -s -X POST "$API_URL/auth/register" \
        -H "Content-Type: application/json" \
        -d "$data")

    if echo "$response" | grep -q '"token"'; then
        token=$(echo "$response" | grep -o '"token":"[^"]*"' | cut -d'"' -f4)
        user_id=$(echo "$response" | grep -o '"id":"[^"]*"' | cut -d'"' -f4)
        log_success "Created $role: $email (ID: $user_id)"
        echo "$token"
    else
        log_warn "Failed to create $role ($email): $response"
        echo ""
    fi
}

log_info "Creating demo accounts via API at $API_URL..."

# Create CLIENT
CLIENT_EMAIL="demo-client-$SUFFIX@example.com"
CLIENT_TOKEN=$(create_account "$CLIENT_EMAIL" "password123" "Demo Client $SUFFIX" "CLIENT")

# Create CONTRACTOR with fictional CRB number
CONTRACTOR_EMAIL="demo-contractor-$SUFFIX@example.com"
CONTRACTOR_CRB="CRB-DEMO-$SUFFIX"
CONTRACTOR_TOKEN=$(create_account "$CONTRACTOR_EMAIL" "password123" "Demo Contractor $SUFFIX" "CONTRACTOR" "$CONTRACTOR_CRB")

# Create ADMIN (requires ADMIN role, use provisioning endpoint or direct DB)
ADMIN_EMAIL="demo-admin-$SUFFIX@example.com"
ADMIN_TOKEN=$(create_account "$ADMIN_EMAIL" "password123" "Demo Admin $SUFFIX" "ADMIN")

echo ""
log_success "Demo accounts created:"
echo -e "  ${GREEN}CLIENT:${NC}     $CLIENT_EMAIL / password123"
echo -e "  ${GREEN}CONTRACTOR:${NC} $CONTRACTOR_EMAIL / password123"
echo -e "  ${GREEN}  CRB Number:${NC} $CONTRACTOR_CRB (fictional)"
echo -e "  ${GREEN}ADMIN:${NC}      $ADMIN_EMAIL / password123"
echo ""
log_info "All passwords are 'password123' (fictional demo only)"
log_info "To change a password, use the /auth/me endpoint after login or edit directly in DB"
echo ""
log_warn "NOTE: These are fictional demo accounts. They do not represent real CRB-registered contractors."
log_warn "CRB registration numbers shown in Contractor Passports are sandbox-generated for demo purposes only."