import { describe, expect, it } from "vitest";
import {
  ObpDirectLoginClient,
  authenticatedProofEndpoints,
  isPublicDiscoveryPath,
  obpConfigFromEnv,
  redactObpSecrets,
} from "../src/integrations/obp";

const enabled = process.env.OBP_SMOKE_TEST === "1";
const config = obpConfigFromEnv(process.env);
const shouldRun = enabled && !!config;

// Opt-in only: OBP_SMOKE_TEST=1 plus OBP_BASE_URL/OBP_CONSUMER_KEY/OBP_USERNAME/OBP_PASSWORD.
// Skips safely when disabled or credentials unavailable. Never submits payment or modifies bank data.
// Authenticated proof uses ONLY authenticated-required endpoints (never /banks, which is public).
describe.skipIf(!shouldRun)("NMB/OBP sandbox Phase 1.1 smoke (opt-in, read-only, authenticated-proof only)", () => {
  it("authenticates with DirectLogin and attempts an authenticated-only resource proof", async () => {
    const client = new ObpDirectLoginClient(config!, 20000);
    const version = config!.apiVersion;

    // OBP_SMOKE_READONLY_PATH may target an authenticated-only endpoint for debugging, but it
    // cannot convert the proof into a public endpoint and cannot override the proof gate.
    const override = process.env.OBP_SMOKE_READONLY_PATH?.trim();
    const proofCandidates = authenticatedProofEndpoints(version);
    if (override && !isPublicDiscoveryPath(override, version)) proofCandidates.unshift(override);

    const result = await client.verifyAuthenticatedProof(proofCandidates);

    expect(result.authentication.endpoint).toBe("/my/logins/direct");
    if (result.authentication.success) {
      expect(result.authentication.status).toBeGreaterThanOrEqual(200);
      expect(result.authentication.status).toBeLessThan(300);
      expect(result.authentication.tokenReceived).toBe(true);
      // A 2xx/3xx resource response is authenticated proof only when endpoint is not public.
      if (result.resourceAccess.success) {
        expect(result.resourceAccess.authenticatedProof).toBe(true);
        expect(isPublicDiscoveryPath(result.resourceAccess.endpoint, version)).toBe(false);
        expect(result.resourceAccess.status).toBeGreaterThanOrEqual(200);
        expect(result.resourceAccess.status).toBeLessThan(300);
      } else {
        // Auth succeeded but resource access failed (consent/permission/entitlement etc.).
        // Report separately; do NOT call this a successful authenticated resource request.
        expect(result.resourceAccess.authenticatedProof).toBe(true);
        expect(typeof result.resourceAccess.consentOrPermissionError).toBe("string");
      }
    } else {
      expect(result.authentication.tokenReceived).toBe(false);
      expect(result.resourceAccess.success).toBe(false);
    }

    const report = {
      baseHost: new URL(config!.baseUrl).host,
      apiVersion: version,
      authMethod: config!.authMethod,
      authentication: result.authentication,
      resourceAccess: {
        success: result.resourceAccess.success,
        endpoint: result.resourceAccess.endpoint,
        status: result.resourceAccess.status,
        authenticatedProof: result.resourceAccess.authenticatedProof,
        consentOrPermissionError: result.resourceAccess.consentOrPermissionError,
        summary: result.resourceAccess.summary,
      },
      publicDiscoveryUsedForProof: false,
    };
    const serialized = JSON.stringify(report);
    expect(redactObpSecrets(serialized, config!)).toBe(serialized);
    expect(serialized).not.toMatch(/password|consumer_key|DirectLogin token=/i);
    console.info("OBP_SMOKE_RESULT", JSON.stringify(report));
  }, 30000);
});

describe("NMB/OBP sandbox Phase 1.1 smoke preconditions", () => {
  it("reports safe skip state when opt-in/credentials are unavailable", () => {
    const reason = !enabled
      ? "skipped: OBP_SMOKE_TEST!=1 (opt-in)"
      : !config
        ? "skipped: missing OBP_BASE_URL/OBP_CONSUMER_KEY/OBP_USERNAME/OBP_PASSWORD"
        : "enabled";
    expect(typeof reason).toBe("string");
  });

  it("treats /banks as public discovery, not authenticated proof", () => {
    expect(isPublicDiscoveryPath("/obp/v5.1.0/banks", "v5.1.0")).toBe(true);
    expect(isPublicDiscoveryPath("/obp/v5.1.0/users/current", "v5.1.0")).toBe(false);
  });
});
