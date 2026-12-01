import { clearSessionToken, readSessionToken } from "../../utils/session";
import { ApiError } from "./errors";
import { authApi } from "./auth";

const API_ORIGIN = import.meta.env.VITE_API_ORIGIN ?? "http://localhost:4000";
export const API_BASE_URL = `${API_ORIGIN}/api/v1`;

type UnauthorizedListener = () => void;

let unauthorizedListener: UnauthorizedListener | null = null;
let csrfToken: string | null = null;

export function onUnauthorized(listener: UnauthorizedListener | null): void {
  unauthorizedListener = listener;
}

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

interface ApiRequestOptions {
  /** Skip redirect to login on 401, useful for endpoints that handle auth themselves */
  skipAuthRedirect?: boolean;
  /** Request body - will be JSON stringified unless it's FormData or already a BodyInit */
  body?: BodyInit | Record<string, unknown> | null;
  /** Standard fetch options */
  method?: string;
  headers?: HeadersInit;
  cache?: RequestCache;
  credentials?: RequestCredentials;
  redirect?: RequestRedirect;
  referrer?: string;
  referrerPolicy?: ReferrerPolicy;
  integrity?: string;
  keepalive?: boolean;
  signal?: AbortSignal;
  mode?: RequestMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorFromBody(
  body: unknown,
  fallback: string,
): { message: string; resource?: string; code?: string } {
  if (!isRecord(body)) {
    return { message: fallback };
  }

  const resource = typeof body.resource === "string" ? body.resource : undefined;
  const error = body.error;
  if (typeof error === "string" && error.trim()) {
    return { message: error, resource };
  }
  if (isRecord(error)) {
    const message =
      typeof error.message === "string" && error.message.trim() ? error.message : fallback;
    const code = typeof error.code === "string" ? error.code : undefined;
    return { message, resource, code };
  }

  return { message: fallback, resource };
}

let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const result = await authApi.refresh();
      return result.token;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  const token = readSessionToken();

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (csrfToken) {
    headers.set("X-CSRF-Token", csrfToken);
  }

  const { skipAuthRedirect, body, ...init } = options;

  // Determine if body needs JSON stringification
  const isJsonBody = body !== undefined && !(body instanceof FormData) && !(body instanceof URLSearchParams) && !(body instanceof Blob) && !(body instanceof ArrayBuffer) && !(body instanceof ReadableStream) && !ArrayBuffer.isView(body);
  if (isJsonBody) {
    headers.set("Content-Type", "application/json");
  }

  const cache = body === undefined ? "no-store" : init.cache;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    cache,
    credentials: "include",
    body:
      body === undefined
        ? undefined
        : body instanceof FormData
        ? body
        : body instanceof URLSearchParams
        ? body
        : body instanceof Blob
        ? body
        : body instanceof ArrayBuffer
        ? body
        : body instanceof ReadableStream
        ? body
        : ArrayBuffer.isView(body)
        ? body
        : JSON.stringify(body),
  });

  if (response.status === 304) {
    throw new ApiError(
      304,
      "The API returned a cached response with no body. Reload to fetch fresh data.",
    );
  }

  if (response.status === 401 && !skipAuthRedirect) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set("Authorization", `Bearer ${newToken}`);
      if (csrfToken) {
        headers.set("X-CSRF-Token", csrfToken);
      }
      const retry = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers,
        cache,
        credentials: "include",
        body:
          body === undefined
            ? undefined
            : body instanceof FormData
            ? body
            : body instanceof URLSearchParams
            ? body
            : body instanceof Blob
            ? body
            : body instanceof ArrayBuffer
            ? body
            : body instanceof ReadableStream
            ? body
            : ArrayBuffer.isView(body)
            ? body
            : JSON.stringify(body),
      });
      if (retry.status === 401) {
        clearSessionToken();
        setCsrfToken(null);
        unauthorizedListener?.();
        const payload = await retry.json().catch(() => ({}));
        const error = errorFromBody(payload, retry.statusText);
        throw new ApiError(retry.status, error.message, error.resource, error.code);
      }
      const payload = await retry.json().catch(() => ({}));
      return payload as T;
    }

    clearSessionToken();
    setCsrfToken(null);
    unauthorizedListener?.();
    const payload = await response.json().catch(() => ({}));
    const error = errorFromBody(payload, response.statusText);
    throw new ApiError(response.status, error.message, error.resource, error.code);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !skipAuthRedirect) {
      clearSessionToken();
      setCsrfToken(null);
      unauthorizedListener?.();
    }
    const error = errorFromBody(payload, response.statusText);
    throw new ApiError(response.status, error.message, error.resource, error.code);
  }

  return payload as T;
}

export async function apiRequestBlob(path: string): Promise<Blob> {
  const headers = new Headers();
  const token = readSessionToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (csrfToken) {
    headers.set("X-CSRF-Token", csrfToken);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers,
    cache: "no-store",
    credentials: "include",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401) {
      clearSessionToken();
      setCsrfToken(null);
      unauthorizedListener?.();
    }
    const error = errorFromBody(payload, response.statusText);
    throw new ApiError(response.status, error.message, error.resource, error.code);
  }
  return response.blob();
}

export async function getHealth(): Promise<{ status: string; service: string }> {
  const response = await fetch(`${API_ORIGIN}/health`);
  if (!response.ok) {
    throw new ApiError(response.status, "The API health check did not succeed.");
  }
  return response.json() as Promise<{ status: string; service: string }>;
}
