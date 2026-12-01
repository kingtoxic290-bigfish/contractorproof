export type ObpAuthMethod = "direct_login";

export interface ObpConfig {
  /** OBP API base URL, e.g. https://obp-api-sandbox.nmbbank.co.tz (no trailing slash). */
  baseUrl: string;
  /** OBP API version segment used for resource paths, e.g. v5.1.0. Default v5.1.0 (STABLE on NMB sandbox). */
  apiVersion: string;
  authMethod: ObpAuthMethod;
  consumerKey: string;
  username: string;
  password: string;
}

const SENSITIVE_PATTERNS = [/consumer[_-]?key/i, /password/i, /token/i, /authorization/i, /secret/i];

/** Authenticated-only proof endpoints (never include public endpoints like /banks). */
export function authenticatedProofEndpoints(apiVersion: string): string[] {
  return [`/obp/${apiVersion}/users/current`];
}

/** Public/unauthenticated discovery endpoints (must not be used as authenticated proof). */
export function unauthenticatedDiscoveryEndpoints(apiVersion: string): string[] {
  return [`/obp/${apiVersion}/banks`, `/obp/${apiVersion}/root`];
}

export function obpConfigFromEnv(env: NodeJS.ProcessEnv = process.env): ObpConfig | null {
  const baseUrl = env.OBP_BASE_URL?.trim();
  const consumerKey = env.OBP_CONSUMER_KEY?.trim();
  const username = env.OBP_USERNAME?.trim();
  const password = env.OBP_PASSWORD?.trim();
  if (!baseUrl || !consumerKey || !username || !password) return null;
  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiVersion: env.OBP_API_VERSION?.trim() || "v5.1.0",
    authMethod: "direct_login",
    consumerKey,
    username,
    password,
  };
}

export function redactObpSecrets(value: string, config?: Pick<ObpConfig, "consumerKey" | "username" | "password"> | null): string {
  let out = value;
  if (config) {
    for (const secret of [config.consumerKey, config.username, config.password]) {
      if (secret && secret.length >= 4) out = out.split(secret).join("[REDACTED]");
    }
  }
  out = out.replace(/(DirectLogin\s+token=)([^\s"',;]+)/gi, "$1[REDACTED]");
  out = out.replace(/(DirectLogin\s+username=)([^,\s"']+)/gi, "$1[REDACTED]");
  out = out.replace(/(password=)([^,\s"']+)/gi, "$1[REDACTED]");
  out = out.replace(/(consumer_key=)([^,\s"']+)/gi, "$1[REDACTED]");
  out = out.replace(/("token"\s*:\s*")([^"]+)(")/gi, '$1[REDACTED]$3');
  return out;
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_PATTERNS.some((p) => p.test(key));
}

export function isPublicDiscoveryPath(path: string, apiVersion: string): boolean {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return unauthenticatedDiscoveryEndpoints(apiVersion).some((p) => normalized === p || normalized.startsWith(`${p}?`));
}
