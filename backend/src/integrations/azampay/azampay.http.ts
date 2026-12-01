import { AzamPayConfig, redactAzamPaySecrets } from "./azampay.config";

export class AzamPayHttpError extends Error {
  status?: number;
  endpoint?: string;
  constructor(message: string, opts?: { status?: number; endpoint?: string; cause?: unknown }) {
    super(message);
    this.name = "AzamPayHttpError";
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

export function safeJson(text: string): unknown {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export async function azampayFetchJson(
  url: string,
  init: RequestInit,
  config?: Pick<AzamPayConfig, "clientId" | "clientSecret" | "callbackPassword" | "timeoutMs"> | null,
  timeoutMs = config?.timeoutMs ?? 15000,
): Promise<{ res: Response; json: unknown; text: string }> {
  const { signal, clear } = withTimeout(timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      throw new AzamPayHttpError("AzamPay request refused: redirect response not followed", { status: res.status, endpoint: url });
    }
    const text = await res.text();
    return { res, json: safeJson(text), text };
  } catch (e: any) {
    if (e instanceof AzamPayHttpError) throw e;
    if (e?.name === "AbortError") throw new AzamPayHttpError("AzamPay request timed out", { endpoint: url });
    throw new AzamPayHttpError(
      `AzamPay request failed: ${redactAzamPaySecrets(String(e?.message ?? e), config)}`,
      { endpoint: url, cause: e },
    );
  } finally {
    clear();
  }
}
