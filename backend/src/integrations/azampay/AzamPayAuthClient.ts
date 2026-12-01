import { AzamPayConfig, redactAzamPaySecrets } from "./azampay.config";
import { azampayFetchJson, AzamPayHttpError } from "./azampay.http";
import type { AzamPayTokenResponse } from "./azampay.types";

export interface AzamPayToken {
  accessToken: string;
  expiresAt: Date;
  rawExpire?: unknown;
}

function parseExpire(value: unknown, now = Date.now()): Date {
  // Docs show data.expire as an object/value in example; exact format is not fully specified.
  // Support common forms conservatively; default to short-lived token if unknown.
  if (typeof value === "number" && Number.isFinite(value)) {
    // Heuristic: epoch seconds vs milliseconds
    const ms = value > 10_000_000_000 ? value : value * 1000;
    if (ms > now) return new Date(ms);
  }
  if (typeof value === "string") {
    const asNum = Number(value);
    if (Number.isFinite(asNum)) return parseExpire(asNum, now);
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d; // explicit past/invalid-relative dates are honored
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of ["expire", "expiresAt", "expiry", "expiresIn", "exp"]) {
      if (obj[key] !== undefined) return parseExpire(obj[key], now);
    }
  }
  return new Date(now + 23 * 60 * 60 * 1000); // conservative fallback
}

export class AzamPayAuthClient {
  private cached: AzamPayToken | null = null;

  constructor(
    private readonly config: AzamPayConfig,
    private readonly fetchImpl = azampayFetchJson,
  ) {}

  async getAccessToken(options?: { forceRefresh?: boolean; safetyWindowMs?: number }): Promise<string> {
    const safetyWindowMs = options?.safetyWindowMs ?? 60_000;
    if (!options?.forceRefresh && this.cached && this.cached.expiresAt.getTime() - Date.now() > safetyWindowMs) {
      return this.cached.accessToken;
    }
    const token = await this.generateToken();
    this.cached = token;
    return token.accessToken;
  }

  clearCache() {
    this.cached = null;
  }

  async generateToken(): Promise<AzamPayToken> {
    const url = `${this.config.authenticatorBaseUrl}/AppRegistration/GenerateToken`;
    const { res, json } = await this.fetchImpl(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          appName: this.config.appName,
          clientId: this.config.clientId,
          clientSecret: this.config.clientSecret,
        }),
      },
      this.config,
      this.config.timeoutMs,
    );
    if (!res.ok) {
      throw new AzamPayHttpError(
        `AzamPay token generation failed: ${redactAzamPaySecrets(String((json as any)?.message ?? `HTTP ${res.status}`), this.config)}`,
        { status: res.status, endpoint: url },
      );
    }
    const data = json as AzamPayTokenResponse;
    const accessToken = typeof data?.data?.accessToken === "string" ? data.data.accessToken : null;
    if (!accessToken) {
      throw new AzamPayHttpError("AzamPay token response missing accessToken", { status: res.status, endpoint: url });
    }
    return { accessToken, expiresAt: parseExpire(data?.data?.expire), rawExpire: data?.data?.expire };
  }
}
