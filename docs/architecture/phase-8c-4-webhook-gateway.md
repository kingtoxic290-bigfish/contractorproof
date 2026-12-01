# Phase 8C.4.1 — Webhook Gateway Design (Revised)

**Status:** proposal — awaiting implementation approval. Do not implement yet.

## 1. Scope

Add a single-purpose, hard-coded reverse gateway in front of the existing
`POST /api/v1/payments/webhook` endpoint on the main API (`127.0.0.1:4000`).

The gateway is the only thing that listens on `127.0.0.1:4001`. It accepts only
`POST /api/v1/payments/webhook`, enforces a 2 MB body cap, strips
client-controlled headers, forwards the raw body verbatim to a fixed backend
target, and returns the backend's status and body unchanged.

## 2. Safety boundaries (preserved)

- No changes to `.env`.
- No changes to `src/app.ts`, `src/server.ts`, `src/routes/*`,
  `src/controllers/*` — the existing `/api/v1/payments/webhook` route and
  `paymentWebhook.controller` remain untouched.
- No Prisma/Database access from the gateway.
- No Cloudflare installation, authentication, or tunnels.
- No live provider (AzamPay) requests; tests use a local fake backend.
- No git operations.

## 3. Proposed file paths

| Artifact | Path |
|---|---|
| Gateway implementation | `backend/src/gateway/webhook-gateway.ts` |
| Gateway tests | `backend/test/gateway/webhook-gateway.test.ts` |
| (Optional) npm script | `"dev:gateway": "tsx src/gateway/webhook-gateway.ts"` in `backend/package.json` |

No new runtime dependencies: Node `http`, Express (already a dependency),
TypeScript.

## 4. Architecture

### Binding (req. 1)

A standalone `http.Server` created by the gateway module, bound explicitly to
`127.0.0.1:4001` (IPv4 loopback only — not `0.0.0.0`, not IPv6). The main API
keeps listening on `127.0.0.1:4000`; the two are independent processes.

### Backend destination (req. 2)

Hard-coded constant in the gateway module:

```
BACKEND_TARGET = "http://127.0.0.1:4000"
BACKEND_PATH     = "/api/v1/payments/webhook"
```

- No `WEBHOOK_BACKEND_URL` (or similar) environment variable is read.
- No request-controlled destination (no `X-Forwarded-Host`, `Proxy-Url`, etc.).
- The constant is the only production target. Tests may inject a target into a
  test-only `createGateway` option (TypeScript parameter, never an env var or
  request header) so tests can point at a local fake backend.

### Entry point (sketch, not yet implemented)

```ts
const BACKEND_TARGET = "http://127.0.0.1:4000";
const BACKEND_PATH = "/api/v1/payments/webhook";
const HOST = "127.0.0.1";
const PORT = 4001;
const BODY_LIMIT = 2 * 1024 * 1024;      // 2 MB
const MAX_CONCURRENT = 8;               // bounded in-flight gateway requests
const CLIENT_TIMEOUT_MS = 30_000;       // client -> gateway socket timeout
const BACKEND_TIMEOUT_MS = 10_000;      // gateway -> backend timeout
const FORWARDED_HEADERS = new Set(["content-type", "x-azampay-signature"]);

export function createGateway(opts?: { backendTarget?: string }): http.Server { ... }
if (require.main === module) createGateway().listen(PORT, HOST, ...);
```

## 5. Request pipeline (requirements 3–13)

All steps run in order; later steps only run if earlier ones pass.

### 5.1 Path and method gate — before any body is read (reqs. 3, 4, 5)

1. Reject if raw `req.url` contains `?` (query string) → **404**.
2. Reject if raw `req.url` contains `%2F`/`%2f`, `%5C`, `\`, `//`, `/./`,
   `/../`, or a trailing `/` → **404**.
3. Split pathname into segments; reject if any segment is `.` or `..` → **404**.
4. `decodeURIComponent` the pathname (guarded against `URIError` → **404**);
   accept only if it equals exactly `/api/v1/payments/webhook` → otherwise **404**.
5. If the path matched but `req.method !== "POST"` → **405** with `Allow: POST`.

Express routing is bypassed for path matching; matching is done on the raw
`req.url` so percent-encoded separators and dot segments can never slip through
Express's own decoding.

### 5.2 Body — exact bytes, 2 MB cap (reqs. 6, 9)

`express.raw({ type: "*/*", limit: BODY_LIMIT })` runs only after the path
gate. `req.body` is the exact `Buffer` of client bytes; nothing is parsed,
re-encoded, or logged. Bodies over 2 MB → **413** before forwarding. Empty body
is forwarded as-is.

### 5.3 Header filtering (reqs. 7, 8, 13)

Forwarded to the backend: exactly `content-type` and `x-azampay-signature`.
Dropped: `authorization`, `cookie`, `x-forwarded-*`, `host`, `connection`,
`keep-alive`, `transfer-encoding`, `content-length` (recomputed from the body
buffer), `proxy-*`, `apikey`, and every other header. No client-controlled
forwarding headers reach the backend.

Nothing sensitive is logged: access log records only method, path, status code,
duration, and response bytes — never the body, signature, authorization, or
cookie headers.

### 5.4 Concurrency and timeouts (req. 10)

- In-flight semaphore capped at `MAX_CONCURRENT`; requests beyond it → **429**
  with `Retry-After`. `http.Agent({ maxSockets: MAX_CONCURRENT })` as backstop.
- `req.socket.setTimeout(CLIENT_TIMEOUT_MS)` for the client side.
- `backendReq.setTimeout(BACKEND_TIMEOUT_MS)` for the backend side.

### 5.5 Forwarding (reqs. 6, 11, 12)

`http.request(BACKEND_TARGET + BACKEND_PATH, { method, filtered headers })`
with `backendReq.end(req.body)` (raw buffer, byte-exact).

- Client disconnect (`req.aborted` / `res.close`) → `backendReq.destroy()`,
  semaphore released, socket closed; no hanging request.
- Backend connection failure (`ECONNREFUSED`, DNS, etc.) → **502**.
- Backend timeout → `backendReq.destroy()` → **504**.
- Backend responds → forward `backendRes.statusCode` verbatim, the body bytes
  verbatim (`stream.pipeline`), and backend `content-type`. Webhook semantics
  unchanged.

## 6. Logging rule

Single safe access log line per request: `{ method, path, status, durationMs,
responseBytes }`. `x-azampay-signature`, `authorization`, `cookie`, and bodies
never appear in logs.

## 7. Test plan

**Framework:** vitest + supertest, file `backend/test/gateway/webhook-gateway.test.ts`.
**Harness:** test-only `createGateway({ backendTarget: "http://127.0.0.1:<fake-port>" })`
plus a local fake backend (`http.createServer`) that records every received
request (method, path, headers, raw body) and returns a configurable status,
body, delay, or connection error. Production code path uses only the hard-coded
constant; the injected target is a test harness parameter, not an env var or
request input.

### Permitted requests (expect backend semantics echoed)

| # | Case | Expected |
|---|------|----------|
| P1 | POST exact path, `application/json`, valid body, `x-azampay-signature` | Backend status/body echoed; backend received only `content-type` + `x-azampay-signature`; body byte-identical |
| P2 | POST malformed JSON with `application/json` | Forwarded unchanged; gateway returns backend's status (e.g. 400) |
| P3 | POST empty body | Forwarded unchanged |
| P4 | POST body exactly 2 MB | Forwarded (boundary passes) |
| P5 | Client sends `authorization`, `cookie`, `x-forwarded-for`, `apikey` | Backend receives none of them |
| P6 | Backend returns 401/403/400/500 with body | Gateway returns same status + same body |
| P7 | Concurrent burst ≤ `MAX_CONCURRENT` | All served, no 429 |
| P8 | Client disconnects mid-request | Backend request destroyed; no hang; gateway releases semaphore |
| P9 | Backend delay exceeds `BACKEND_TIMEOUT_MS` | 504 |
| P10 | Backend unreachable | 502 |

### Rejected requests

| # | Case | Expected |
|---|------|----------|
| R1 | GET /api/v1/payments/webhook | 405, `Allow: POST` |
| R2 | PUT/PATCH/DELETE on exact path | 405, `Allow: POST` |
| R3 | Any other path (e.g. `/health`, `/api/v1/payments`, `/foo`) | 404 |
| R4 | `/api/v1/payments/webhook/` (trailing slash) | 404 |
| R5 | `/api/v1/payments/webhook?x=1` (query string) | 404 |
| R6 | `/api/v1/payments/webhook%2F` (encoded separator) | 404 |
| R7 | `/api/v1/payments/webhook%5c` (encoded backslash) | 404 |
| R8 | `/api/v1/./payments/webhook` (dot segment) | 404 |
| R9 | `/api/v1/payments/../payments/webhook` (dot-dot segment) | 404 |
| R10 | `/api/v1//payments/webhook` (repeated slashes) | 404 |
| R11 | `/api/v1/payments/%2e%2e/webhook` (encoded dot-dot) | 404 |
| R12 | Body > 2 MB | 413; fake backend must record zero received requests |
| R13 | POST with no content-type | Forwarded (type: `*/*`), body preserved; header filtering still applies |
| R14 | Logs captured across P1/R cases | No body, signature, authorization, or cookie content in any log line |

## 8. Remaining risks

1. **Port availability.** Gateway fails to start if `127.0.0.1:4001` is occupied;
   no env override is permitted by design. Ops must ensure port 4001 is free.
2. **Upstream coupling.** The gateway depends on the main API being up on
   port 4000; gateway startup does not verify the backend (backend errors
   surface as 502 at request time).
3. **Single-process concurrency bound.** The in-flight semaphore is
   in-memory; running multiple gateway instances would require an external
   rate limiter (not in scope; single instance by design).
4. **Memory.** Bodies are buffered in full (bounded by 2 MB); backend
   responses are streamed where possible.
5. **Test port contention.** Tests bind a fake backend to an ephemeral port
   and inject it via `createGateway` (test-only parameter) to avoid fixed-port
   collisions.
6. **Express 413 handling.** `express.raw` emits `entity.too.large`; the
   gateway installs its own minimal error handler to return a consistent 413
   before any forwarding.

## 9. Not in scope (deferred)

- TLS (loopback only).
- Request signing/verification in the gateway (handled by the backend
  controller).
- Retries on backend failure (single attempt; failure → 502/504).
- Process supervision / auto-restart.

## 10. Next step

On implementation approval: create `backend/src/gateway/webhook-gateway.ts`,
`backend/test/gateway/webhook-gateway.test.ts`, optionally add the
`dev:gateway` script, run `npm run lint` and `npm test` in `backend/`.
