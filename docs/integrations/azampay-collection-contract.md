# AzamPay MNO Checkout — Collection Contract Assessment

This document records the integration contract between ContractorProof's collection domain and AzamPay MNO checkout. It clearly distinguishes verified documentation from code assumptions, mock-tested behavior, sandbox-verified behavior, and outstanding questions.

**No assumptions are labeled as official AzamPay requirements.**

## 1. Confirmed Provider Documentation (Official Docs)

None found in this repository. A search for "azampay" across all `*.md` files returned zero results. All references to "Official docs" in the source code are code comments that have not been independently verified against published AzamPay documentation.

## 2. Code Assumptions (Unverified Against Official Docs)

The following are inferred from source code comments marked "Official docs" but have NOT been independently confirmed:

### Checkout Request
- **Endpoint:** `POST {checkoutBaseUrl}/azampay/mno/checkout`
  - Sandbox default: `https://sandbox.azampay.co.tz/azampay/mno/checkout`
  - Production default: `https://checkout.azampay.co.tz/azampay/mno/checkout`
- **Authentication:** Bearer token from `POST {authenticatorBaseUrl}/AppRegistration/GenerateToken`
  - Sandbox authenticator: `https://authenticator-sandbox.azampay.co.tz`
  - Production authenticator: `https://authenticator.azampay.co.tz`
  - Token body: `{ appName, clientId, clientSecret }`
- **Request fields:** `accountNumber`, `amount`, `currency`, `externalId`, `provider`
  - `provider` values: `Airtel` | `Tigo` | `Halopesa` | `Azampesa` | `Mpesa`
  - `externalId` maps to ContractorProof `collectionInstruction.externalReference` (format: `COLL-{uuid}`)
  - `accountNumber` maps to the recipient MSISDN/account
- **Amount unit:** Unverified. Code requires `AZAMPAY_AMOUNT_UNIT` env to be explicitly `"minor"` or `"major"` before submitting. No assumption is made about which unit AzamPay expects.
- **Response fields:** `transactionId`, `message`, `success`
  - `success === false` → collection treated as FAILED
  - Otherwise → ACCEPTED (not confirmed settlement)
- **Timeout:** Default 15000ms, configurable via `AZAMPAY_TIMEOUT_MS`

### Callback Requirements
- **Required fields (13):** `message`, `user`, `password`, `clientId`, `transactionstatus`, `operator`, `reference`, `externalreference`, `utilityref`, `amount`, `transid`, `msisdn`, `mnoreference`
- **Signature:** RSA SHA-256 PKCS#1 v1.5 over canonical string `{utilityref}{externalreference}{transactionstatus}{operator}`
  - `amount` is NOT in the signed payload — amount tampering is not cryptographically protected
- **Public key:** Source mechanism unverified. Code supports `AZAMPAY_CALLBACK_PUBLIC_KEY_PEM` env or a caller-supplied `getPublicKeyPem(authToken)` function. No public-key endpoint URL exists in code or config.
- **Callback credentials:** `user`/`password`/`clientId` optionally validated against env `AZAMPAY_CALLBACK_USER`/`AZAMPAY_CALLBACK_PASSWORD`. Validation rule unconfirmed.
- **Provider retry semantics:** Unknown. No documented retry behavior in code.

### Checkout Status Query
- **No checkout status-query endpoint exists in code.** `AzamPayCollectionAdapter.queryStatus()` returns `UNKNOWN` with message "checkout status query not implemented: official checkout status endpoint unverified".
- The disbursement client has `getTransactionStatus` (`/api/v1/azampay/transactionstatus?pgReferenceId=...&bankName=...`) but that is for disbursements (pgReferenceId), not MNO checkout collections (transactionId/externalId). Different resource types, different identifiers.

## 3. Mock-Tested Behaviour

All AzamPay integration unit tests use mocked `fetchImpl` — no live network calls:

| Test File | What Is Mock-Tested |
|-----------|-------------------|
| `test/azampay/azampay.auth.test.ts` | Token request/caching, expiry parsing, error redaction |
| `test/azampay/azampay.checkout-callback.test.ts` | Required field parsing, signature payload construction, RSA verification, tamper detection |
| `test/azampay/azampay.collection-adapter.test.ts` | Checkout submission payload shape, ACCEPTED/FAILED mapping, callback parse/normalize, signature verification, `queryStatus` returns UNKNOWN |
| `test/azampay/azampay.disbursement.test.ts` | Disbursement checksum primitive, disburse/nameLookup/transactionStatus endpoints, callback parsing |
| `test/azampay/provider-factory.test.ts` | Provider resolution, AzamPay not wired to payout flow |

## 4. Sandbox-Verified Behaviour

None. No sandbox tests have been executed against live AzamPay endpoints. All verification is against mocked adapters.

## 5. Implementation Safeguards (Code-Level)

| Safeguard | Location |
|-----------|----------|
| `AZAMPAY_AMOUNT_UNIT` must be explicitly `"minor"` or `"major"` before checkout submission | `AzamPayCollectionAdapter.ts:82-85` |
| Signature verification required before any callback state change | `collectionCallback.service.ts:57-60` |
| Amount/currency validated against instruction before settlement | `collectionCallback.service.ts:99-116` |
| Terminal-state protection: CONFIRMED/FAILED/CANCELLED cannot be reversed | `collectionCallback.service.ts:166-182` |
| Contradictory terminal callbacks → CONFLICT, not silent override | `collectionCallback.service.ts:167-178` |
| Deposit idempotency on `reference: collection:{id}` | `collection.service.ts:220-224` |
| Journal idempotency on `reference: deposit:{id}` | `funding.service.ts:230` |
| `confirmDeposit` throws `ALREADY_CONFIRMED` on double confirm | `funding.service.ts:212-214` |
| AzamPay NOT wired to existing payout flow | `provider.factory.ts:41-46` |
| No checkout status-query endpoint implemented | `AzamPayCollectionAdapter.ts:98-101` |
| **Checkout sends `externalReference` (COLL-{uuid}) as `externalId`; callback echoes same; lookup by `externalReference` succeeds** | `AzamPayCollectionAdapter.ts:77-95`, `collection.service.ts:169-175`, `collectionCallback.service.ts:83-84` |
| **Regression tests for correlation chain: correct correlation, unknown reference quarantine, duplicate rejection, amount mismatch, invalid signature, contradictory callbacks** | `test/collection.domain.test.ts` (reference correlation regression suite) |
| **Adapter rejects missing/empty externalReference before outbound HTTP** | `AzamPayCollectionAdapter.ts:44-47` |
| **Database `@unique` constraint on `CollectionInstruction.externalReference` enforces one non-null value per instruction** | `prisma/schema.prisma:968`, migration `20261110000000_add_collection_domain` |

## 6. Reference Correlation Chain (Corrected)

**Previous (broken) chain:**
1. `CollectionInstruction.id` (UUID) → sent as `externalId` in checkout
2. AzamPay echoes UUID as `externalreference` in callback
3. Callback lookup by `externalReference` (COLL-{uuid}) → **FAILS** (UUID ≠ COLL-{uuid})

**Corrected chain:**
1. `CollectionInstruction.externalReference` (COLL-{uuid}, created at `collection.service.ts:63`) → sent as `externalId` in checkout (`AzamPayCollectionAdapter.ts:94`)
2. AzamPay echoes `COLL-{uuid}` as `externalreference` in callback (per Dart/Python/Go SDKs — **unverified in sandbox**)
3. Callback lookup by `externalReference: event.providerRef` (`collectionCallback.service.ts:83-84`) → **SUCCEEDS** (exact match)

**Files corrected:**
- `AzamPayCollectionAdapter.ts:94`: `externalId: input.externalReference` (was `input.instructionId`)
- `collection.service.ts:171`: passes `externalReference: existing.externalReference` to adapter
- `collectionCallback.service.ts:83-84`: uses `findUnique({ where: { externalReference: event.providerRef } })` — relies on DB `@unique` constraint; not a duplicate-detection mechanism

**Regression tests added:** `test/collection.domain.test.ts` (reference correlation regression suite) covering correct correlation, unknown reference quarantine, duplicate providerEventId rejection, amount mismatch quarantine, invalid signature rejection, contradictory callback CONFLICT, and DB unique constraint enforcement.

## 7. Outstanding Questions

1. Does AzamPay provide a checkout status-query endpoint (by `transactionId` or `externalId`)? Without it, `UNKNOWN` collections can only be resolved by waiting for a provider callback.
2. What is the official mechanism to obtain/rotate the AzamPay callback public key?
3. Does AzamPay expect checkout amount in minor units or major units?
4. Does AzamPay guarantee `externalreference` uniqueness per collection checkout?
5. Does AzamPay send `user`/`password`/`clientId` in callbacks, and does it expect receiver validation?
6. What HTTP response does AzamPay expect from the callback webhook? What retry behavior does it use?

## 8. API Endpoints (Collection Domain)

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/v1/collections` | POST | Authenticated | Create collection instruction |
| `/api/v1/collections/:collectionId/submit` | POST | Authenticated | Submit to provider |
| `/api/v1/collections/:collectionId` | GET | Authenticated | Get collection instruction |
| `/api/v1/collections/project/:projectId` | GET | Authenticated | List collections for project |
| `/api/v1/collections/:collectionId/cancel` | POST | Authenticated | Cancel collection |
| `/api/v1/collections/:collectionId/events` | GET | Authenticated | List callback events for collection |
| `/api/v1/collections/project/:projectId/events` | GET | Authenticated | List callback events for project |
| `/api/v1/collections/admin/unresolved` | GET | Admin only | Unresolved collections report |
| `/api/v1/collections/admin/:id/investigation` | GET | Admin only | Investigation timeline |

## 9. Safety Boundaries

- No manual confirmation of collections
- No manual funding adjustments
- No automatic retry of UNKNOWN instructions
- No reversal based solely on a contradictory callback
- No invented AzamPay status-query endpoint
- No disbursement integration in collection domain
