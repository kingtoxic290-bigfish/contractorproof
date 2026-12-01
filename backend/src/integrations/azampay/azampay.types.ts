export interface AzamPayTokenResponse {
  data?: { accessToken?: unknown; expire?: unknown } | null;
  message?: string | null;
  success?: boolean;
  statusCode?: number;
}

export interface AzamPayMnoCheckoutRequest {
  accountNumber: string;
  amount: number;
  currency: string;
  externalId: string;
  provider: "Airtel" | "Tigo" | "Halopesa" | "Azampesa" | "Mpesa";
  additionalProperties?: Record<string, unknown> | null;
}

export interface AzamPayMnoCheckoutResponse {
  transactionId?: string | null;
  message?: string | null;
  success?: boolean;
}

export interface AzamPayCollectionCallback {
  message: string;
  user: string;
  password: string;
  clientId: string;
  transactionstatus: string;
  operator: string;
  reference: string;
  externalreference: string;
  utilityref: string;
  amount: string;
  transid: string;
  msisdn: string;
  mnoreference: string;
  submerchantAcc?: unknown;
  additionalProperties?: Record<string, unknown> | null;
  signature?: string | null;
}

export interface AzamPayDisbursementRequest {
  source: {
    countryCode: string;
    fullName: string;
    bankName: string;
    accountNumber: string;
    currency: string;
  };
  destination: {
    countryCode: string;
    fullName: string;
    bankName: string;
    accountNumber: string;
    currency: string;
  };
  transferDetails: {
    type: string;
    amount: number;
    dateInEpoch: number;
  };
  externalReferenceId: string;
  additionalProperties?: Record<string, unknown> | null;
  checksum: string;
  remarks?: string | null;
}

export interface AzamPayDisbursementResponse {
  pgReferenceId?: string;
  message?: string;
  success?: boolean;
  statusCode?: number;
}

export interface AzamPayNameLookupRequest {
  bankName?: string | null;
  accountNumber?: string | null;
  checksum: string;
}

export interface AzamPayNameLookupResponse {
  fname?: string | null;
  lname?: string | null;
  name?: string | null;
  message?: string | null;
  status?: boolean;
  statusCode?: number;
  accountNumber?: string | null;
  bankName?: string | null;
}

export interface AzamPayTransactionStatusResponse {
  pgReferenceId?: string;
  message?: string;
  success?: boolean;
  statusCode?: number;
}

export interface AzamPayDisbursementCallback {
  additionalProperties?: Record<string, unknown> | null;
  initiatorReferenceId?: string;
  fspReferenceId?: string;
  pgReferenceId?: string;
  amount?: string;
  status?: string;
  message?: string;
  operator?: string;
}
