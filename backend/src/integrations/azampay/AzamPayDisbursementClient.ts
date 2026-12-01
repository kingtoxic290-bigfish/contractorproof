import { AzamPayConfig } from "./azampay.config";
import { AzamPayAuthClient } from "./AzamPayAuthClient";
import { azampayFetchJson, AzamPayHttpError } from "./azampay.http";
import type {
  AzamPayDisbursementCallback,
  AzamPayDisbursementRequest,
  AzamPayDisbursementResponse,
  AzamPayNameLookupRequest,
  AzamPayNameLookupResponse,
  AzamPayTransactionStatusResponse,
} from "./azampay.types";
import { buildAzamPayDisbursementChecksum } from "./azampay.checksum";

export interface AzamPayDisbursementClientOptions {
  config: AzamPayConfig;
  authClient?: AzamPayAuthClient;
  fetchImpl?: typeof azampayFetchJson;
}

export class AzamPayDisbursementClient {
  private readonly auth: AzamPayAuthClient;
  private readonly fetchImpl: typeof azampayFetchJson;

  constructor(private readonly opts: AzamPayDisbursementClientOptions) {
    this.auth = opts.authClient ?? new AzamPayAuthClient(opts.config);
    this.fetchImpl = opts.fetchImpl ?? azampayFetchJson;
  }

  /**
   * Submits a disbursement request.
   * SAFETY: checksum field construction is not fully specified in reviewed docs ("contact us for fields").
   * This method requires a precomputed checksum or explicit checksumFields and key material.
   * It does not guess field ordering.
   */
  async disburse(
    input: Omit<AzamPayDisbursementRequest, "checksum"> & {
      checksum?: string;
      checksumFields?: string[];
      checksumPrivateKeyPem?: string;
    },
  ): Promise<AzamPayDisbursementResponse> {
    const checksum =
      input.checksum ??
      (input.checksumFields && input.checksumPrivateKeyPem
        ? buildAzamPayDisbursementChecksum(input.checksumFields, input.checksumPrivateKeyPem)
        : null);
    if (!checksum) {
      throw new AzamPayHttpError(
        "AzamPay disbursement checksum is required and field construction is unresolved; provide checksum or verified checksumFields+key material",
      );
    }
    const body: AzamPayDisbursementRequest = {
      source: input.source,
      destination: input.destination,
      transferDetails: input.transferDetails,
      externalReferenceId: input.externalReferenceId,
      additionalProperties: input.additionalProperties ?? null,
      checksum,
      remarks: input.remarks ?? null,
    };
    const token = await this.auth.getAccessToken();
    const url = `${this.opts.config.disbursementBaseUrl}/api/v1/azampay/disburse`;
    const { res, json } = await this.fetchImpl(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      },
      this.opts.config,
      this.opts.config.timeoutMs,
    );
    const data = json as AzamPayDisbursementResponse | null;
    if (!res.ok) {
      throw new AzamPayHttpError(data?.message ?? `AzamPay disbursement failed: HTTP ${res.status}`, {
        status: res.status,
        endpoint: url,
      });
    }
    return data ?? {};
  }

  async nameLookup(
    input: Omit<AzamPayNameLookupRequest, "checksum"> & { checksum?: string; checksumFields?: string[]; checksumPrivateKeyPem?: string },
  ): Promise<AzamPayNameLookupResponse> {
    const checksum =
      input.checksum ??
      (input.checksumFields && input.checksumPrivateKeyPem
        ? buildAzamPayDisbursementChecksum(input.checksumFields, input.checksumPrivateKeyPem)
        : null);
    if (!checksum) {
      throw new AzamPayHttpError("AzamPay name lookup checksum is required and field construction is unresolved");
    }
    const token = await this.auth.getAccessToken();
    const url = `${this.opts.config.disbursementBaseUrl}/api/v1/azampay/namelookup`;
    const { res, json } = await this.fetchImpl(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ bankName: input.bankName ?? null, accountNumber: input.accountNumber ?? null, checksum }),
      },
      this.opts.config,
      this.opts.config.timeoutMs,
    );
    const data = json as AzamPayNameLookupResponse | null;
    if (!res.ok) {
      throw new AzamPayHttpError(data?.message ?? `AzamPay name lookup failed: HTTP ${res.status}`, {
        status: res.status,
        endpoint: url,
      });
    }
    return data ?? {};
  }

  async getTransactionStatus(input: { pgReferenceId: string; bankName: string }): Promise<AzamPayTransactionStatusResponse> {
    const token = await this.auth.getAccessToken();
    const qs = new URLSearchParams({ pgReferenceId: input.pgReferenceId, bankName: input.bankName });
    const url = `${this.opts.config.disbursementBaseUrl}/api/v1/azampay/transactionstatus?${qs.toString()}`;
    const { res, json } = await this.fetchImpl(
      url,
      { method: "GET", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } },
      this.opts.config,
      this.opts.config.timeoutMs,
    );
    const data = json as AzamPayTransactionStatusResponse | null;
    if (!res.ok) {
      throw new AzamPayHttpError(data?.message ?? `AzamPay transaction status failed: HTTP ${res.status}`, {
        status: res.status,
        endpoint: url,
      });
    }
    return data ?? {};
  }

  parseCallback(rawBody: string): AzamPayDisbursementCallback {
    return JSON.parse(rawBody) as AzamPayDisbursementCallback;
  }
}
