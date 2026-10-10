#!/usr/bin/env bash
set -euo pipefail

# ContractorProof Local Demo Launcher
# Starts PostgreSQL (if needed), Hardhat, Backend, and Frontend in order.
# Preserves existing database and avoids destructive operations.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONTRACTS_DIR="$ROOT_DIR/contracts"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Process tracking
PIDS=()
SERVICE_NAMES=()

# Cleanup function
cleanup() {
    echo -e "\n${YELLOW}Shutting down services...${NC}"
    for i in "${!PIDS[@]}"; do
        pid="${PIDS[$i]}"
        name="${SERVICE_NAMES[$i]}"
        if kill -0 "$pid" 2>/dev/null; then
            echo -e "  Stopping $name (PID $pid)..."
            kill -TERM "$pid" 2>/dev/null || true
        fi
    done
    # Wait for processes to terminate
    for pid in "${PIDS[@]}"; do
        wait "$pid" 2>/dev/null || true
    done
    echo -e "${GREEN}All services stopped.${NC}"
}

trap cleanup EXIT INT TERM

# Helper functions
log_info() { echo -e "${BLUE}[INFO]${NC} $*"; }
log_success() { echo -e "${GREEN}[OK]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_error() { echo -e "${RED}[ERROR]${NC} $*"; }

check_command() {
    if ! command -v "$1" &>/dev/null; then
        log_error "Required command '$1' not found. Please install it."
        exit 1
    fi
}

check_port() {
    local port=$1
    local service=$2
    if nc -zv localhost "$port" 2>/dev/null; then
        log_warn "Port $port is already in use (expected for $service)."
        return 0
    fi
    return 1
}

wait_for_port() {
    local port=$1
    local service=$2
    local timeout=${3:-30}
    local deadline=$(($(date +%s) + timeout))
    while (( $(date +%s) < deadline )); do
        if nc -zv localhost "$port" 2>/dev/null; then
            return 0
        fi
        sleep 0.5
    done
    return 1
}

wait_for_http() {
    local url=$1
    local service=$2
    local timeout=${3:-30}
    local deadline=$(($(date +%s) + timeout))
    while (( $(date +%s) < deadline )); do
        if curl -sf "$url" >/dev/null 2>&1; then
            return 0
        fi
        sleep 0.5
    done
    return 1
}

wait_for_rpc_chain_id() {
    local rpc_url=$1
    local expected_chain_id=$2
    local timeout=${3:-30}
    local deadline=$(($(date +%s) + timeout))
    while (( $(date +%s) < deadline )); do
        response=$(curl -sf -X POST "$rpc_url" \
            -H "Content-Type: application/json" \
            -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' 2>/dev/null || true)
        if [[ -n "$response" ]]; then
            result=$(echo "$response" | grep -o '"result":"[^"]*"' | cut -d'"' -f4 || true)
            if [[ -n "$result" && "$result" == "$expected_chain_id" ]]; then
                return 0
            fi
        fi
        sleep 0.5
    done
    return 1
}

# Prerequisite checks
log_info "Checking prerequisites..."
check_command node
check_command npm
check_command curl
check_command nc

# Check PostgreSQL (port 5433)
log_info "Checking PostgreSQL on port 5433..."
if check_port 5433 "PostgreSQL"; then
    log_success "PostgreSQL is reachable on port 5433"
else
    log_info "PostgreSQL not detected. Attempting to start via Docker..."
    if command -v docker &>/dev/null; then
        if docker run -d --name contractorproof-postgres \
            -e POSTGRES_USER=contractorproof \
            -e POSTGRES_PASSWORD=contractorproof \
            -e POSTGRES_DB=contractorproof \
            -p 5433:5432 \
            -v contractorproof_pgdata:/var/lib/postgresql/data \
            postgres:16-alpine >/dev/null 2>&1; then
            log_info "PostgreSQL container started. Waiting for readiness..."
            if wait_for_port 5433 "PostgreSQL" 30; then
                log_success "PostgreSQL is ready"
            else
                log_error "PostgreSQL did not become ready in time"
                exit 1
            fi
        else
            log_error "Failed to start PostgreSQL container. Is Docker running?"
            exit 1
        fi
    else
        log_error "Docker not available. Please start PostgreSQL manually on port 5433."
        exit 1
    fi
fi

# Check and start Hardhat (port 8545)
log_info "Checking Hardhat RPC on port 8545..."
if check_port 8545 "Hardhat"; then
    log_warn "Port 8545 already in use. Verifying chain ID..."
    if wait_for_rpc_chain_id "http://127.0.0.1:8545" "0x7a69" 10; then
        log_success "Existing Hardhat node has correct chain ID (31337)"
        HARDHAT_ALREADY_RUNNING=1
    else
        log_error "Port 8545 is occupied but not a valid Hardhat node (chain ID mismatch)."
        log_error "Please stop the existing process on port 8545 and retry."
        exit 1
    fi
else
    HARDHAT_ALREADY_RUNNING=0
    log_info "Starting Hardhat node and deploying contract..."
    cd "$CONTRACTS_DIR"
    npm run dev:chain &
    HARDHAT_PID=$!
    PIDS+=("$HARDHAT_PID")
    SERVICE_NAMES+=("Hardhat")

    log_info "Waiting for Hardhat RPC to be ready (chain ID 31337)..."
    if wait_for_rpc_chain_id "http://127.0.0.1:8545" "0x7a69" 60; then
        log_success "Hardhat RPC is ready with chain ID 31337"
    else
        log_error "Hardhat RPC did not become ready with correct chain ID"
        exit 1
    fi
fi

# Verify contract address in backend/.env
log_info "Verifying contract deployment..."
if [[ -f "$BACKEND_DIR/.env" ]]; then
    CONTRACT_ADDRESS=$(grep '^CONTRACT_ADDRESS=' "$BACKEND_DIR/.env" | cut -d'=' -f2 || true)
    if [[ -n "$CONTRACT_ADDRESS" ]]; then
        log_success "Contract address found in backend/.env: $CONTRACT_ADDRESS"
        # Verify contract code exists at address
        if [[ "$HARDHAT_ALREADY_RUNNING" == "0" ]]; then
            # Give deploy script a moment to write the address
            sleep 2
        fi
    else
        log_warn "CONTRACT_ADDRESS not set in backend/.env. Deploy may still be in progress."
    fi
else
    log_error "backend/.env not found"
    exit 1
fi

# Check and start Backend (port 4000)
log_info "Checking Backend API on port 4000..."
if check_port 4000 "Backend"; then
    log_warn "Port 4000 already in use. Verifying health endpoint..."
    if wait_for_http "http://localhost:4000/health" "Backend" 10; then
        log_success "Existing Backend is healthy"
        BACKEND_ALREADY_RUNNING=1
    else
        log_error "Port 4000 is occupied but /health endpoint not responding."
        exit 1
    fi
else
    BACKEND_ALREADY_RUNNING=0
    log_info "Starting Backend API..."
    cd "$BACKEND_DIR"
    npm run dev &
    BACKEND_PID=$!
    PIDS+=("$BACKEND_PID")
    SERVICE_NAMES+=("Backend")

    log_info "Waiting for Backend /health endpoint..."
    if wait_for_http "http://localhost:4000/health" "Backend" 30; then
        log_success "Backend API is ready at http://localhost:4000"
    else
        log_error "Backend /health did not respond in time"
        exit 1
    fi
fi

# Check and start Frontend (port 5173)
log_info "Checking Frontend on port 5173..."
if check_port 5173 "Frontend"; then
    log_warn "Port 5173 already in use. Verifying Vite server..."
    if wait_for_http "http://localhost:5173" "Frontend" 10; then
        log_success "Existing Frontend is responding"
        FRONTEND_ALREADY_RUNNING=1
    else
        log_error "Port 5173 is occupied but Vite server not responding."
        exit 1
    fi
else
    FRONTEND_ALREADY_RUNNING=0
    log_info "Starting Frontend (Vite dev server)..."
    cd "$FRONTEND_DIR"
    npm run dev &
    FRONTEND_PID=$!
    PIDS+=("$FRONTEND_PID")
    SERVICE_NAMES+=("Frontend")

    log_info "Waiting for Frontend to respond..."
    if wait_for_http "http://localhost:5173" "Frontend" 30; then
        log_success "Frontend is ready at http://localhost:5173"
    else
        log_error "Frontend did not respond in time"
        exit 1
    fi
fi

# Summary
echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  ContractorProof Local Demo is Ready!${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo ""
echo -e "  ${BLUE}Frontend:${NC}     http://localhost:5173"
echo -e "  ${BLUE}Backend API:${NC}  http://localhost:4000"
echo -e "  ${BLUE}Health Check:${NC} http://localhost:4000/health"
echo -e "  ${BLUE}Hardhat RPC:${NC}  http://127.0.0.1:8545"
echo -e "  ${BLUE}PostgreSQL:${NC}   postgresql://contractorproof:contractorproof@localhost:5433/contractorproof"
echo ""
echo -e "  ${YELLOW}Chain ID:${NC} 31337 (Hardhat local)"
echo -e "  ${YELLOW}Contract:${NC} $CONTRACT_ADDRESS"
echo ""
echo -e "  ${YELLOW}Press Ctrl+C to stop all services started by this script.${NC}"
echo ""

# Keep script running and show logs
if [[ ${#PIDS[@]} -gt 0 ]]; then
    log_info "Streaming logs from started services (Ctrl+C to stop)..."
    wait "${PIDS[@]}"
else
    log_info "All services were already running. Press Ctrl+C to exit."
    # Wait for interrupt
    while true; do sleep 1; done
fi