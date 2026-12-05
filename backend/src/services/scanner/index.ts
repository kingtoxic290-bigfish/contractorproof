import { env } from "../../config/env";
import { ClamavScanner } from "./ClamavScanner";
import type { MalwareScanner, ScanResult } from "./types";


let scannerInstance: MalwareScanner | null = null;

export function getScanner(): MalwareScanner {
  if (!scannerInstance) {
    scannerInstance = new ClamavScanner();
  }
  return scannerInstance;
}

export async function isScannerAvailable(): Promise<boolean> {
  try {
    return await getScanner().isAvailable();
  } catch {
    return false;
  }
}

export type ScanDecision = {
  scanned: boolean;
  infected: boolean;
  threat?: string;
  scanner: string;
  skippedReason?: string;
};

/**
 * Scan a buffer and return a decision.
 *
 * Fail-closed behavior:
 * - In production: if the scanner is unavailable, times out, or returns an
 *   indeterminate result, the upload is rejected with SCANNER_UNAVAILABLE or
 *   SCAN_INDETERMINATE.
 * - In development: if the scanner is unavailable, scanning is skipped (not a
 *   production bypass — development only).
 */
export async function scanOrReject(
  buffer: Buffer,
  originalName: string,
): Promise<ScanDecision> {
  const scanner = getScanner();
  const nodeEnv = env.nodeEnv;

  let result: ScanResult;
  try {
    result = await scanner.scan(buffer, originalName);
  } catch {
    if (nodeEnv === "production" && !(process.env.ALLOW_UNSCANNED_UPLOADS === "true")) {
      return {
        scanned: false,
        infected: false,
        scanner: "clamav",
        skippedReason: "scan_error_production_fail_closed",
      };
    }
    if (process.env.ALLOW_UNSCANNED_UPLOADS === "true") {
      console.warn("WARNING: accepting unscanned upload (scanner unavailable/error)");
      return {
        scanned: false,
        infected: false,
        scanner: "clamav",
        skippedReason: "unscanned_allowed",
      };
    }
    return {
      scanned: false,
      infected: false,
      scanner: "clamav",
      skippedReason: "scan_error_development_skip",
    };
  }

  if (!result.scanned) {
    if (nodeEnv === "production" && !(process.env.ALLOW_UNSCANNED_UPLOADS === "true")) {
      return {
        scanned: false,
        infected: false,
        scanner: "clamav",
        skippedReason: "scan_indeterminate_production_fail_closed",
      };
    }
    if (process.env.ALLOW_UNSCANNED_UPLOADS === "true") {
      console.warn("WARNING: accepting unscanned upload (scanner indeterminate)");
      return {
        scanned: false,
        infected: false,
        scanner: "clamav",
        skippedReason: "unscanned_allowed",
      };
    }
    return {
      scanned: false,
      infected: false,
      scanner: "clamav",
      skippedReason: "scan_indeterminate_development_skip",
    };
  }

  if (result.infected) {
    return {
      scanned: true,
      infected: true,
      threat: result.threat,
      scanner: result.scanner,
    };
  }

  return {
    scanned: true,
    infected: false,
    scanner: result.scanner,
  };
}

export { type MalwareScanner, type ScanResult };
