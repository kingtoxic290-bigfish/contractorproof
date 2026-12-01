export type AzamPayMode = "sandbox" | "production";

export interface AzamPayConfig {
  mode: AzamPayMode;
  appName: string;
  clientId: string;
  clientSecret: string;
  authenticatorBaseUrl: string;
  checkoutBaseUrl: string;
  disbursementBaseUrl: string;
  /** Optional callback body credential check for checkout callbacks (docs show user/password/clientId fields). */
  callbackUser?: string;
  callbackPassword?: string;
  /** Portal-issued API key (X-API-KEY), required for sandbox API calls. */
  apiKey?: string;
  /** Timeout for HTTP requests in ms. */
  timeoutMs: number;
}

const SENSITIVE = [/client.?secret/i, /password/i, /token/i, /authorization/i, /access.?token/i, /secret/i, /api.?key/i, /checksum/i];

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export function azampayConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AzamPayConfig | null {
  const appName = env.AZAMPAY_APP_NAME?.trim();
  const clientId = env.AZAMPAY_CLIENT_ID?.trim();
  const clientSecret = env.AZAMPAY_CLIENT_SECRET?.trim();
  if (!appName || !clientId || !clientSecret) return null;
  const mode: AzamPayMode = env.AZAMPAY_MODE === "production" ? "production" : "sandbox";
  return {
    mode,
    appName,
    clientId,
    clientSecret,
    authenticatorBaseUrl: trimTrailingSlash(
      env.AZAMPAY_AUTHENTICATOR_BASE_URL?.trim() ||
        (mode === "production"
          ? "https://authenticator.azampay.co.tz"
          : "https://authenticator-sandbox.azampay.co.tz"),
    ),
    checkoutBaseUrl: trimTrailingSlash(
      env.AZAMPAY_CHECKOUT_BASE_URL?.trim() ||
        (mode === "production" ? "https://checkout.azampay.co.tz" : "https://sandbox.azampay.co.tz"),
    ),
    disbursementBaseUrl: trimTrailingSlash(
      env.AZAMPAY_DISBURSEMENT_BASE_URL?.trim() ||
        (mode === "production"
          ? "https://api-disbursement.azampay.co.tz"
          : "https://api-disbursement-sandbox.azampay.co.tz"),
    ),
    callbackUser: env.AZAMPAY_CALLBACK_USER?.trim() || undefined,
    callbackPassword: env.AZAMPAY_CALLBACK_PASSWORD?.trim() || undefined,
    apiKey: env.AZAMPAY_API_KEY?.trim() || undefined,
    timeoutMs: Number(env.AZAMPAY_TIMEOUT_MS ?? 15000),
  };
}

export function redactAzamPaySecrets(value: string, config?: Pick<AzamPayConfig, "clientId" | "clientSecret" | "callbackPassword" | "apiKey"> | null): string {
  let out = value;
  if (config) {
    for (const secret of [config.clientSecret, config.clientId, config.callbackPassword, config.apiKey]) {
      if (secret && secret.length >= 4) out = out.split(secret).join("[REDACTED]");
    }
  }
  out = out.replace(/("accessToken"\s*:\s*")([^"]+)(")/gi, '$1[REDACTED]$3');
  out = out.replace(/("clientSecret"\s*:\s*")([^"]+)(")/gi, '$1[REDACTED]$3');
  out = out.replace(/("apiKey"\s*:\s*")([^"]+)(")/gi, '$1[REDACTED]$3');
  out = out.replace(/("password"\s*:\s*")([^"]+)(")/gi, '$1[REDACTED]$3');
  out = out.replace(/(Bearer\s+)([A-Za-z0-9\-._~+/]+=*)/gi, '$1[REDACTED]');
  out = out.replace(/(X-API-?[Kk]ey:\s*)([^\s]+)/gi, '$1[REDACTED]');
  return out;
}

export function isSensitiveAzamPayKey(key: string): boolean {
  return SENSITIVE.some((p) => p.test(key));
}
