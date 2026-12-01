import { AzamPayConfig, redactAzamPaySecrets } from "./azampay.config";
import { azampayFetchJson, AzamPayHttpError } from "./azampay.http";

export interface AzamPayPublicKeyResponse {
  success: boolean;
  format: string;
  publicKey: string;
}

function isValidPemPublicKey(pem: string): boolean {
  if (!pem || typeof pem !== "string") return false;
  const trimmed = pem.trim();
  return (
    trimmed.startsWith("-----BEGIN PUBLIC KEY-----") &&
    trimmed.endsWith("-----END PUBLIC KEY-----") &&
    trimmed.length > 50
  );
}

export async function fetchAzamPayPublicKeyPem(
  checkoutBaseUrl: string,
  accessToken: string,
  config: AzamPayConfig,
): Promise<string> {
  const apiKey = config.apiKey;
  if (!apiKey || apiKey.trim() === "") {
    throw new AzamPayHttpError(
      "AzamPay public key fetch failed: missing X-API-KEY (AZAMPAY_API_KEY not configured)",
      { endpoint: `${checkoutBaseUrl.replace(/\/+$/, "")}/azampay/v1/public-key?format=Pem` },
    );
  }
  const url = `${checkoutBaseUrl.replace(/\/+$/, "")}/azampay/v1/public-key?format=Pem`;
  const { res, json } = await azampayFetchJson(
    url,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        "X-API-KEY": apiKey,
      },
    },
    config,
    config.timeoutMs,
  );

  if (!res.ok) {
    throw new AzamPayHttpError(
      `AzamPay public key fetch failed: HTTP ${res.status}`,
      { status: res.status, endpoint: url },
    );
  }

  const data = json as AzamPayPublicKeyResponse | null;
  if (!data) {
    throw new AzamPayHttpError("AzamPay public key response body is not valid JSON", { endpoint: url });
  }

  if (data.success !== true) {
    throw new AzamPayHttpError(
      `AzamPay public key request unsuccessful: ${redactAzamPaySecrets(String(data.publicKey ?? "no message"), config)}`,
      { status: res.status, endpoint: url },
    );
  }

  if (data.format !== "Pem") {
    throw new AzamPayHttpError(
      `AzamPay public key returned unexpected format: ${data.format}`,
      { status: res.status, endpoint: url },
    );
  }

  if (!isValidPemPublicKey(data.publicKey)) {
    throw new AzamPayHttpError("AzamPay public key is missing or malformed", { status: res.status, endpoint: url });
  }

  return data.publicKey;
}