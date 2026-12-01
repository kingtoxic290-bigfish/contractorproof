import {
  ObpConfig,
  authenticatedProofEndpoints,
  isPublicDiscoveryPath,
  redactObpSecrets,
} from "./obp.config";

export interface ObpAuthResult {
  tokenReceived: boolean;
  endpoint: string;
  status: number;
}

export interface ObpReadOnlyResult<T = unknown> {
  endpoint: string;
  status: number;
  data: T;
  summary: Record<string, unknown>;
  authenticatedProof: boolean;
}

export interface ObpAuthenticatedProofResult {
  /** Authentication step (DirectLogin token acquisition). */
  authentication: { success: boolean; endpoint: string; status: number; tokenReceived: boolean };
  /** Authenticated-only resource request. Never uses public endpoints. */
  resourceAccess: {
    success: boolean;
    endpoint: string;
    status?: number;
    authenticatedProof: boolean;
    summary?: Record<string, unknown>;
    /** Present when auth succeeded but endpoint returned consent/permission/entitlement error. */
    consentOrPermissionError?: string;
  };
}

export class ObpSandboxError extends Error {
  status?: number;
  endpoint?: string;
  constructor(message: string, opts?: { status?: number; endpoint?: string; cause?: unknown }) {
    super(message);
    this.name = "ObpSandboxError";
    this.status = opts?.status;
    this.endpoint = opts?.endpoint;
    if (opts?.cause !== undefined) (this as Error & { cause?: unknown }).cause = opts.cause;
  }
}

function withTimeout(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

function safeJson(text: string): unknown {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function obpMessage(payload: unknown, config?: ObpConfig): string | undefined {
  const msg = typeof (payload as any)?.message === "string" ? (payload as any).message : undefined;
  return msg ? redactObpSecrets(msg, config) : undefined;
}

function isConsentOrPermissionError(status: number, payload: unknown): boolean {
  if (status === 403) return true;
  const msg = String((payload as any)?.message ?? "");
  return /OBP-200\d\d|OBP-20\d\d\d|consent|permission|entitlement|role|authoris|authoriz|not allowed|forbidden/i.test(msg)
    && !/User not logged in/i.test(msg);
}

export function summarizeObpPayload(payload: unknown): Record<string, unknown> {
  if (payload == null) return { type: String(payload) };
  if (Array.isArray(payload)) return { type: "array", length: payload.length };
  if (typeof payload !== "object") return { type: typeof payload };
  const obj = payload as Record<string, unknown>;
  const summary: Record<string, unknown> = { type: "object", keys: Object.keys(obj).slice(0, 12) };
  if (typeof obj.user_id === "string") summary.user_id = obj.user_id;
  if (typeof obj.username === "string") summary.username_present = true;
  if (typeof obj.provider === "string") summary.provider = obj.provider;
  if (Array.isArray(obj.banks)) {
    summary.banks_count = obj.banks.length;
    const first = obj.banks[0] as Record<string, unknown> | undefined;
    if (first && typeof first.id === "string") summary.first_bank_id = first.id;
  }
  if (Array.isArray(obj.accounts)) summary.accounts_count = obj.accounts.length;
  if (typeof obj.code === "number" || typeof obj.code === "string") summary.code = obj.code;
  if (typeof obj.message === "string") summary.message = redactObpSecrets(obj.message);
  return summary;
}

export class ObpDirectLoginClient {
  constructor(private readonly config: ObpConfig, private readonly timeoutMs = 15000) {}

  private url(path: string): string {
    if (/^https?:\/\//i.test(path)) {
      const target = new URL(path);
      const base = new URL(this.config.baseUrl);
      if (target.host !== base.host || target.protocol !== base.protocol) {
        throw new ObpSandboxError("OBP request refused: cross-host URL not allowed", { endpoint: path });
      }
      return path;
    }
    return `${this.config.baseUrl}${path.startsWith("/") ? "" : "/"}${path}`;
  }

  private async fetchJson(url: string, init: RequestInit, endpoint: string): Promise<{ res: Response; json: unknown; text: string }> {
    const { signal, clear } = withTimeout(this.timeoutMs);
    try {
      // redirect: manual prevents credential leakage to a different host via redirects.
      const res = await fetch(url, { ...init, signal, redirect: "manual" });
      if (res.status >= 300 && res.status < 400) {
        throw new ObpSandboxError("OBP request refused: redirect response not followed (credential safety)", { status: res.status, endpoint });
      }
      const text = await res.text();
      const json = safeJson(text);
      return { res, json, text };
    } catch (e: any) {
      if (e instanceof ObpSandboxError) throw e;
      if (e?.name === "AbortError") throw new ObpSandboxError("OBP request timed out", { endpoint });
      throw new ObpSandboxError(`OBP request failed: ${redactObpSecrets(String(e?.message ?? e), this.config)}`, { endpoint, cause: e });
    } finally {
      clear();
    }
  }

  /**
   * DirectLogin token acquisition.
   * OBP spec: POST /my/logins/direct with Authorization header containing
   * DirectLogin username=...,password=...,consumer_key=... (comma-separated key=value pairs).
   * Response: {"token":"..."} on success.
   */
  async authenticate(): Promise<ObpAuthResult & { token: string }> {
    const endpoint = "/my/logins/direct";
    const authHeader =
      `DirectLogin username=${JSON.stringify(this.config.username)},` +
      `password=${JSON.stringify(this.config.password)},` +
      `consumer_key=${JSON.stringify(this.config.consumerKey)}`;
    const { res, json } = await this.fetchJson(this.url(endpoint), {
      method: "POST",
      headers: { Authorization: authHeader, "Content-Type": "application/json", Accept: "application/json" },
    }, endpoint);
    if (!res.ok) {
      throw new ObpSandboxError(`OBP DirectLogin failed: ${obpMessage(json, this.config) ?? `HTTP ${res.status}`}`, { status: res.status, endpoint });
    }
    const token = typeof (json as any)?.token === "string" ? (json as any).token : null;
    if (!token) throw new ObpSandboxError("OBP DirectLogin response missing token", { status: res.status, endpoint });
    return { token, tokenReceived: true, endpoint, status: res.status };
  }

  async getReadOnly<T = unknown>(path: string, token: string, opts?: { requireAuthenticatedProof?: boolean }): Promise<ObpReadOnlyResult<T>> {
    const endpoint = path.startsWith("/") ? path : `/${path}`;
    if (opts?.requireAuthenticatedProof && isPublicDiscoveryPath(endpoint, this.config.apiVersion)) {
      throw new ObpSandboxError("OBP authenticated proof refused: endpoint is public/unauthenticated discovery", { endpoint });
    }
    const { res, json, text } = await this.fetchJson(this.url(endpoint), {
      method: "GET",
      headers: { Authorization: `DirectLogin token=${token}`, Accept: "application/json" },
    }, endpoint);
    const data = json ?? { raw: redactObpSecrets(text.slice(0, 300), this.config) };
    if (!res.ok) {
      throw new ObpSandboxError(`OBP read-only request failed: ${obpMessage(data, this.config) ?? `HTTP ${res.status}`}`, { status: res.status, endpoint });
    }
    return { endpoint, status: res.status, data: data as T, summary: summarizeObpPayload(data), authenticatedProof: !isPublicDiscoveryPath(endpoint, this.config.apiVersion) };
  }

  /**
   * Verifies authenticated access using only authenticated-required endpoints.
   * Public discovery endpoints (e.g. /banks) are never accepted as proof.
   * Reports authentication success and resource-access/consent failure separately.
   */
  async verifyAuthenticatedProof(authenticatedEndpoints: string[] = authenticatedProofEndpoints(this.config.apiVersion)): Promise<ObpAuthenticatedProofResult> {
    const candidates = authenticatedEndpoints.filter((ep) => !isPublicDiscoveryPath(ep, this.config.apiVersion));
    if (candidates.length === 0) {
      return {
        authentication: { success: false, endpoint: "/my/logins/direct", status: 0, tokenReceived: false },
        resourceAccess: { success: false, endpoint: "", authenticatedProof: false, consentOrPermissionError: "No authenticated-only proof endpoint provided" },
      };
    }
    let auth: (ObpAuthResult & { token: string }) | null = null;
    try {
      auth = await this.authenticate();
    } catch (e: any) {
      const err = e instanceof ObpSandboxError ? e : new ObpSandboxError(redactObpSecrets(String(e?.message ?? e), this.config));
      return {
        authentication: { success: false, endpoint: err.endpoint ?? "/my/logins/direct", status: err.status ?? 0, tokenReceived: false },
        resourceAccess: { success: false, endpoint: candidates[0]!, authenticatedProof: true, consentOrPermissionError: "Authentication did not succeed; resource request not attempted" },
      };
    }
    const authentication = { success: true, endpoint: auth.endpoint, status: auth.status, tokenReceived: auth.tokenReceived };
    let lastConsent: string | undefined;
    for (const endpoint of candidates) {
      try {
        const readOnly = await this.getReadOnly(endpoint, auth.token, { requireAuthenticatedProof: true });
        return {
          authentication,
          resourceAccess: { success: true, endpoint: readOnly.endpoint, status: readOnly.status, authenticatedProof: true, summary: readOnly.summary },
        };
      } catch (e: any) {
        const err = e instanceof ObpSandboxError ? e : null;
        // Try to classify consent/permission from status/message.
        if (err?.status && isConsentOrPermissionError(err.status, { message: err.message })) {
          lastConsent = redactObpSecrets(err.message, this.config);
          return {
            authentication,
            resourceAccess: { success: false, endpoint, status: err.status, authenticatedProof: true, consentOrPermissionError: lastConsent },
          };
        }
        if (err?.status === 401) {
          // Auth token rejected by resource endpoint - unusual; report as resource failure, not successful proof.
          return {
            authentication,
            resourceAccess: { success: false, endpoint, status: err.status, authenticatedProof: true, consentOrPermissionError: "Resource endpoint rejected token (401); authentication token acquisition succeeded but resource access was not accepted" },
          };
        }
        lastConsent = err ? redactObpSecrets(err.message, this.config) : redactObpSecrets(String(e?.message ?? e), this.config);
      }
    }
    return {
      authentication,
      resourceAccess: { success: false, endpoint: candidates[0]!, authenticatedProof: true, consentOrPermissionError: lastConsent ?? "Authenticated proof endpoint failed" },
    };
  }

  /** Unauthenticated/public discovery only. Never reported as authenticated proof. */
  async getPublicDiscovery<T = unknown>(path: string): Promise<ObpReadOnlyResult<T>> {
    const endpoint = path.startsWith("/") ? path : `/${path}`;
    const { res, json, text } = await this.fetchJson(this.url(endpoint), {
      method: "GET",
      headers: { Accept: "application/json" },
    }, endpoint);
    const data = json ?? { raw: redactObpSecrets(text.slice(0, 300), this.config) };
    if (!res.ok) throw new ObpSandboxError(`OBP public discovery failed: ${obpMessage(data, this.config) ?? `HTTP ${res.status}`}`, { status: res.status, endpoint });
    return { endpoint, status: res.status, data: data as T, summary: summarizeObpPayload(data), authenticatedProof: false };
  }
}
