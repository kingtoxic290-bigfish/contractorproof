import { Prisma } from "@prisma/client";
import { evidenceRepository } from "../../repositories/evidence.repository";
import { evidenceVersionRepository } from "../../repositories/evidenceVersion.repository";
import { projectRepository } from "../../repositories/project.repository";
import { prisma } from "../../repositories/prisma";
import { RepositoryError } from "../../repositories/errors";
import type { StorageService } from "../storage/StorageService";
import { localStorageService } from "../storage/LocalFilesystemStorageService";
import { EVIDENCE_ERROR_CODES, EvidenceError } from "./errors";
import { hashEvidenceBytes } from "./hash";
import { scanOrReject, type ScanDecision } from "../scanner";
import { workflowNotificationService } from "../workflowNotification.service";
import type {
  AppendEvidenceInput,
  EvidenceBytes,
  EvidenceView,
  EvidenceVersionView,
  UploadEvidenceInput,
} from "./types";
import { requireUuid, validateUploadBuffer } from "./validation";

function isPrismaKnown(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function toVersionView(version: {
  id: string;
  evidenceId: string;
  versionNumber: number;
  sha256: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
}): EvidenceVersionView {
  return {
    id: version.id,
    evidenceId: version.evidenceId,
    versionNumber: version.versionNumber,
    sha256: version.sha256,
    fileName: (version as any).fileName,
    mimeType: (version as any).mimeType,
    sizeBytes: version.sizeBytes,
    createdAt: version.createdAt.toISOString(),
  };
}

function toEvidenceView(
  row: any,
): EvidenceView {
  const current = (row as any).currentVersion ?? (row as any).EvidenceVersion_Evidence_currentVersionId_idToEvidenceVersion;
  return {
    id: row.id,
    milestoneId: row.milestoneId,
    uploadedById: row.uploadedById,
    currentVersionId: row.currentVersionId,
    fileName: (row as any).fileName ?? current?.fileName,
    sha256: (row as any).sha256 ?? current?.sha256,
    mimeType: (row as any).mimeType ?? current?.mimeType,
    sizeBytes: (row as any).sizeBytes ?? current?.sizeBytes,
    status: row.status,
    verificationStatus: "PENDING",
    currentVersion: current ? toVersionView(current) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapWriteError(error: unknown): never {
  if (error instanceof EvidenceError) {
    throw error;
  }
  if (error instanceof RepositoryError) {
    if (error.message === "evidence not found") {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.EVIDENCE_NOT_FOUND, "evidence not found");
    }
    throw new EvidenceError(EVIDENCE_ERROR_CODES.VALIDATION_ERROR, error.message);
  }
  if (isPrismaKnown(error, "P2002")) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.HASH_CONFLICT,
      "an evidence version with this SHA-256 already exists",
    );
  }
  if (isPrismaKnown(error, "P2003")) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.VALIDATION_ERROR,
      "related record is invalid",
    );
  }
  throw new EvidenceError(
    EVIDENCE_ERROR_CODES.STORAGE_FAILED,
    "evidence could not be recorded",
  );
}

export class EvidenceService {
  constructor(private readonly storage: StorageService = localStorageService) {}

  async create(input: UploadEvidenceInput): Promise<EvidenceView> {
    const milestoneId = requireUuid(input.milestoneId, "milestoneId");
    const uploadedById = requireUuid(input.uploadedById, "uploadedById");
    const validated = validateUploadBuffer(input.buffer, input.originalName, input.mimeType);

    // Malware scan before storage — fail closed in production.
    const scan = await scanOrReject(input.buffer, input.originalName);
    if (scan.infected) {
      throw new EvidenceError(
        EVIDENCE_ERROR_CODES.MALWARE_DETECTED,
        scan.threat ? `malware detected: ${scan.threat}` : "malware detected",
      );
    }
    if (!scan.scanned && scan.skippedReason?.includes("production_fail_closed")) {
      throw new EvidenceError(
        EVIDENCE_ERROR_CODES.SCANNER_UNAVAILABLE,
        "malware scanner is unavailable",
      );
    }
    if (!scan.scanned && scan.skippedReason?.includes("indeterminate")) {
      throw new EvidenceError(
        EVIDENCE_ERROR_CODES.SCAN_INDETERMINATE,
        "malware scan returned an indeterminate result",
      );
    }

    const sha256 = hashEvidenceBytes(input.buffer);

    const milestone = await projectRepository.getMilestoneById(milestoneId);
    if (!milestone) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.MILESTONE_NOT_FOUND, "milestone not found");
    }

    const scanAt = scan.scanned ? new Date() : null;
    const result = await this.persistAfterStore({
      fileName: validated.fileName,
      mimeType: validated.mimeType,
      buffer: input.buffer,
      scanStatus: scan.scanned ? "CLEAN" : "SKIPPED",
      scanThreat: scan.threat ?? null,
      scanScanner: scan.scanner,
      scanAt,
      write: (storageReference, sizeBytes) =>
        evidenceRepository.createWithInitialVersion({
          milestoneId,
          uploadedById,
          fileName: validated.fileName,
          storageReference,
          mimeType: validated.mimeType,
          sizeBytes,
          sha256,
          scanStatus: scan.scanned ? "CLEAN" : "SKIPPED",
          scanThreat: scan.threat ?? null,
          scanScanner: scan.scanner,
          scanAt,
          createdById: uploadedById,
        }),
    });

    const milestoneRecord = await projectRepository.getMilestoneById(milestoneId);
    const project = milestoneRecord ? await projectRepository.getProjectById(milestoneRecord.projectId) : null;
    if ((project as any)?.User || (project as any)?.clientId) {
      await workflowNotificationService.evidenceSubmitted({
        evidenceId: result.id,
        milestoneId: result.milestoneId,
        projectId: project!.id,
        fileName: result.fileName,
        uploadedById,
      });
    }

    return result;
  }

  async appendVersion(input: AppendEvidenceInput): Promise<EvidenceView> {
    const evidenceId = requireUuid(input.evidenceId, "evidenceId");
    const uploadedById = requireUuid(input.uploadedById, "uploadedById");
    const validated = validateUploadBuffer(input.buffer, input.originalName, input.mimeType);

    // Malware scan before storage — fail closed in production.
    const scan = await scanOrReject(input.buffer, input.originalName);
    if (scan.infected) {
      throw new EvidenceError(
        EVIDENCE_ERROR_CODES.MALWARE_DETECTED,
        scan.threat ? `malware detected: ${scan.threat}` : "malware detected",
      );
    }
    if (!scan.scanned && scan.skippedReason?.includes("production_fail_closed")) {
      throw new EvidenceError(
        EVIDENCE_ERROR_CODES.SCANNER_UNAVAILABLE,
        "malware scanner is unavailable",
      );
    }
    if (!scan.scanned && scan.skippedReason?.includes("indeterminate")) {
      throw new EvidenceError(
        EVIDENCE_ERROR_CODES.SCAN_INDETERMINATE,
        "malware scan returned an indeterminate result",
      );
    }

    const sha256 = hashEvidenceBytes(input.buffer);

    const existing = await evidenceRepository.findById(evidenceId);
    if (!existing) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.EVIDENCE_NOT_FOUND, "evidence not found");
    }

    const scanAt = scan.scanned ? new Date() : null;
    return this.persistAfterStore({
      fileName: validated.fileName,
      mimeType: validated.mimeType,
      buffer: input.buffer,
      scanStatus: scan.scanned ? "CLEAN" : "SKIPPED",
      scanThreat: scan.threat ?? null,
      scanScanner: scan.scanner,
      scanAt,
      write: (storageReference, sizeBytes) =>
        evidenceRepository.appendVersion({
          evidenceId,
          fileName: validated.fileName,
          storageReference,
          mimeType: validated.mimeType,
          sizeBytes,
          sha256,
          scanStatus: scan.scanned ? "CLEAN" : "SKIPPED",
          scanThreat: scan.threat ?? null,
          scanScanner: scan.scanner,
          scanAt,
          createdById: uploadedById,
        }),
    });
  }

  async getById(evidenceId: string): Promise<EvidenceView> {
    const id = requireUuid(evidenceId, "evidenceId");
    const row = await evidenceRepository.findById(id);
    if (!row) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.EVIDENCE_NOT_FOUND, "evidence not found");
    }
    return toEvidenceView({ ...row, currentVersion: (row as any).currentVersion ?? (row as any).EvidenceVersion_Evidence_currentVersionId_idToEvidenceVersion } as any);
  }

  async listByMilestone(milestoneId: string): Promise<EvidenceView[]> {
    const id = requireUuid(milestoneId, "milestoneId");
    const rows = await evidenceRepository.findByMilestoneId(id);
    return rows.map((row: any) => toEvidenceView({ ...row, currentVersion: row.currentVersion ?? row.EvidenceVersion_Evidence_currentVersionId_idToEvidenceVersion } as any));
  }

  async listByProject(projectId: string): Promise<EvidenceView[]> {
    const id = requireUuid(projectId, "projectId");
    const project = await projectRepository.getProjectById(id);
    if (!project) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.PROJECT_NOT_FOUND, "project not found");
    }
    const milestones = await projectRepository.listProjectMilestones(id);
    const groups = await Promise.all(
      milestones.map((milestone) => evidenceRepository.findByMilestoneId(milestone.id)),
    );
    return groups.flat().map((r: any) => toEvidenceView({ ...r, currentVersion: r.currentVersion ?? r.EvidenceVersion_Evidence_currentVersionId_idToEvidenceVersion } as any));
  }

  async listAccessible(where: Parameters<typeof evidenceRepository.findAccessible>[0]) {
    const rows = await evidenceRepository.findAccessible(where);
    return rows.map((r: any) => toEvidenceView({ ...r, currentVersion: r.currentVersion ?? r.EvidenceVersion_Evidence_currentVersionId_idToEvidenceVersion } as any));
  }

  async listVersions(evidenceId: string): Promise<EvidenceVersionView[]> {
    const id = requireUuid(evidenceId, "evidenceId");
    const evidence = await evidenceRepository.findById(id);
    if (!evidence) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.EVIDENCE_NOT_FOUND, "evidence not found");
    }
    const versions = await evidenceVersionRepository.findByEvidenceId(id);
    return versions.map(toVersionView);
  }

  async getVersion(versionId: string): Promise<EvidenceVersionView> {
    const id = requireUuid(versionId, "evidenceVersionId");
    const version = await evidenceVersionRepository.findById(id);
    if (!version) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.VERSION_NOT_FOUND, "evidence version not found");
    }
    return toVersionView(version);
  }

  /**
   * Authorized download helper. Returns bytes and display metadata only.
   * Never returns storageReference, filesystem paths, or storage keys.
   */
  async readVersionBytes(versionId: string): Promise<EvidenceBytes> {
    const id = requireUuid(versionId, "evidenceVersionId");
    const version = await evidenceVersionRepository.findById(id);
    if (!version) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.VERSION_NOT_FOUND, "evidence version not found");
    }
    return this.readStoredVersion(version);
  }

  async readCurrentBytes(evidenceId: string): Promise<EvidenceBytes> {
    const id = requireUuid(evidenceId, "evidenceId");
    const evidence = await evidenceRepository.findById(id);
    const version = (evidence as any)?.currentVersion ?? (evidence as any)?.EvidenceVersion_Evidence_currentVersionId_idToEvidenceVersion;
    if (!evidence || !version) {
      throw new EvidenceError(EVIDENCE_ERROR_CODES.EVIDENCE_NOT_FOUND, "evidence not found");
    }
    return this.readStoredVersion(version);
  }

  /**
   * Filesystem and PostgreSQL are not one atomic transaction.
   *
   * Compensation:
   * 1. Validate metadata and file constraints (no I/O).
   * 2. Hash the uploaded buffer (same bytes that will be stored).
   * 3. StorageService.save — object exists without a DB row.
   * 4. Write Evidence / EvidenceVersion. If this fails, StorageService.remove
   *    the new key so a successful HTTP/service result cannot point at a
   *    missing file, and a failed write does not leave a permanent orphan
   *    when compensation runs.
   *
   * A crash between save and remove can leave an unreferenced object.
   * The service never leaves Evidence metadata pointing at a file that was
   * not stored. Agent 2 must not persist client-supplied storage keys.
   */
  private async persistAfterStore(params: {
    fileName: string;
    mimeType: string;
    buffer: Buffer;
    scanStatus: string;
    scanThreat: string | null;
    scanScanner: string;
    scanAt: Date | null;
    write: (
      storageReference: string,
      sizeBytes: number,
    ) => ReturnType<typeof evidenceRepository.createWithInitialVersion>;
  }): Promise<EvidenceView> {
    let storedKey: string | undefined;
    try {
      const stored = await this.storage.save({
        originalName: params.fileName,
        buffer: params.buffer,
        mimeType: params.mimeType,
      });
      storedKey = stored.storageKey;
      const row = await params.write(stored.storageKey, stored.sizeBytes);
    return toEvidenceView({ ...row, currentVersion: (row as any).currentVersion ?? (row as any).EvidenceVersion_Evidence_currentVersionId_idToEvidenceVersion } as any);
    } catch (error) {
      if (storedKey) {
        await this.storage.remove(storedKey).catch(() => undefined);
      }
      mapWriteError(error);
    }
  }

  private async readStoredVersion(version: any): Promise<EvidenceBytes> {
    try {
      const buffer = await this.storage.read((version as any).storageReference ?? (version as any).storageKey ?? (version as any).storageKeyId);
      return {
        evidenceId: (version as any).evidenceId,
        evidenceVersionId: (version as any).id,
        versionNumber: (version as any).versionNumber,
        fileName: (version as any).fileName,
        mimeType: (version as any).mimeType,
        sizeBytes: (version as any).sizeBytes,
        sha256: (version as any).sha256,
        buffer,
      };
    } catch {
      throw new EvidenceError(
        EVIDENCE_ERROR_CODES.STORAGE_FAILED,
        "evidence file is unavailable",
      );
    }
  }
}

export const evidenceService = new EvidenceService();
