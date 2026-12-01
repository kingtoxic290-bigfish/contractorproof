import { execFile } from "child_process";
import { mkdtemp, rm, writeFile } from "fs/promises";
import os from "os";
import path from "path";
import { env } from "../../config/env";
import type { MalwareScanner, ScanResult } from "./types";

const CLAMAV_DEFAULT_TIMEOUT_MS = 30_000;
const CLAMAV_HOST_DEFAULT = "127.0.0.1";
const CLAMAV_PORT_DEFAULT = 3310;

export type ClamavScanOutcome = "CLEAN" | "INFECTED" | "ERROR";

function clamdConfigured(): boolean {
  return Boolean(env.clamavHost && env.clamavPort);
}

export class ClamavScanner implements MalwareScanner {
  private readonly timeoutMs: number;
  private readonly useClamd: boolean;
  private readonly host: string;
  private readonly port: number;
  private availabilityChecked = false;
  private availabilityResult = false;

  constructor() {
    this.timeoutMs = Number(env.clamavTimeoutMs ?? CLAMAV_DEFAULT_TIMEOUT_MS);
    this.useClamd = clamdConfigured();
    this.host = env.clamavHost ?? CLAMAV_HOST_DEFAULT;
    this.port = env.clamavPort ?? CLAMAV_PORT_DEFAULT;
  }

  async isAvailable(): Promise<boolean> {
    if (this.availabilityChecked) return this.availabilityResult;
    try {
      await this.execFileWithTimeout("clamscan", ["--version"], 5_000);
      this.availabilityResult = true;
    } catch {
      this.availabilityResult = false;
    }
    this.availabilityChecked = true;
    return this.availabilityResult;
  }

  async scan(buffer: Buffer, originalName: string): Promise<ScanResult> {
    const safeName = String(originalName ?? "upload")
      .replaceAll("\0", "")
      .replaceAll("\\", "/")
      .split("/")
      .pop()!
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 200) || "upload";

    const outcome = await this.runClamscan(buffer, safeName);

    if (outcome === "INFECTED") {
      return {
        scanned: true,
        infected: true,
        threat: "malware",
        scanner: "clamav",
      };
    }

    return {
      scanned: true,
      infected: false,
      scanner: "clamav",
    };
  }

  private async runClamscan(buffer: Buffer, safeName: string): Promise<ClamavScanOutcome> {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "cp-scan-"));
    try {
      const filePath = path.join(tmpDir, safeName);
      await writeFile(filePath, buffer);

      const args = this.useClamd
        ? ["--host", `${this.host}:${this.port}`, filePath]
        : ["--no-summary", "--stdout", filePath];

      const result = await this.execFileWithTimeout("clamscan", args, this.timeoutMs);

      if (result.status === 0) {
        return "CLEAN";
      }

      if (result.status === 1) {
        return "INFECTED";
      }

      return "ERROR";
    } finally {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private execFileWithTimeout(
    command: string,
    args: string[],
    timeoutMs: number,
  ): Promise<{ stdout: string; status: number | null; signal: string | null }> {
    return new Promise((resolve) => {
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill("SIGKILL");
        } catch {
          // ignore
        }
        resolve({ stdout: "", status: null, signal: "SIGKILL" });
      }, timeoutMs);

      const child = execFile(command, args, (error, stdout) => {
        clearTimeout(timer);
        if (timedOut) return;

        if (error) {
          const code =
            typeof (error as NodeJS.ErrnoException & { code?: number }).code === "number"
              ? (error as NodeJS.ErrnoException & { code?: number }).code!
              : null;
          resolve({
            stdout: stdout ?? "",
            status: code,
            signal: (error as NodeJS.ErrnoException & { signal?: string }).signal ?? null,
          });
          return;
        }
        resolve({
          stdout: stdout ?? "",
          status: 0,
          signal: null,
        });
      });
    });
  }
}
