import path from "path";
import {
  allowedMimeForExtension,
  canonicalizeMime,
  EVIDENCE_MAX_FILE_BYTES,
} from "./config";
import { EVIDENCE_ERROR_CODES, EvidenceError } from "./errors";
import {
  detectMagicBytes,
  isLikelyText,
  isValidOfficePackage,
  magicBytesForExtension,
} from "./magicBytes";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TEXT_EXTENSIONS = new Set([".csv", ".txt"]);

export function requireUuid(value: string | undefined, field: string): string {
  if (!value || !UUID_PATTERN.test(value)) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.VALIDATION_ERROR,
      `${field} must be a valid UUID`,
    );
  }
  return value;
}

export function sanitizeOriginalName(originalName: string | undefined): string {
  if (!originalName || !originalName.trim()) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.VALIDATION_ERROR,
      "originalName is required",
    );
  }
  const base = path.basename(originalName.replaceAll("\0", "").replaceAll("\\", "/")).trim();
  if (!base || base === "." || base === "..") {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.VALIDATION_ERROR,
      "originalName is invalid",
    );
  }
  return base.slice(0, 255);
}

function extensionMatchesMagicBytes(
  extension: string,
  buffer: Buffer,
): { ok: boolean; detected: string | undefined } {
  const detected = detectMagicBytes(buffer);
  const expected = magicBytesForExtension(extension);

  // Text files (.csv, .txt) have no magic bytes; validate as likely text.
  if (TEXT_EXTENSIONS.has(extension.toLowerCase())) {
    if (!isLikelyText(buffer)) {
      return { ok: false, detected: "binary" };
    }
    return { ok: true, detected: undefined };
  }

  if (!expected) {
    return { ok: true, detected };
  }

  if (!detected) {
    return { ok: false, detected: undefined };
  }

  if (extension === ".docx" || extension === ".xlsx") {
    // Both are ZIP/OOXML containers; magic bytes alone confirm ZIP.
    if (detected === ".docx" || detected === ".xlsx") {
      // Reject arbitrary ZIP files renamed as DOCX/XLSX by requiring the
      // Office Open XML package structure for the claimed extension.
      if (!isValidOfficePackage(buffer, extension)) {
        return { ok: false, detected };
      }
      return { ok: true, detected };
    }
    return { ok: false, detected };
  }

  return { ok: detected === extension, detected };
}

export function validateUploadBuffer(
  buffer: Buffer | undefined,
  originalName: string,
  mimeType: string | undefined,
): { fileName: string; mimeType: string } {
  if (!buffer) {
    throw new EvidenceError(EVIDENCE_ERROR_CODES.FILE_EMPTY, "file is required");
  }
  if (buffer.length === 0) {
    throw new EvidenceError(EVIDENCE_ERROR_CODES.FILE_EMPTY, "file must not be empty");
  }
  if (buffer.length > EVIDENCE_MAX_FILE_BYTES) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.FILE_TOO_LARGE,
      `file exceeds the ${EVIDENCE_MAX_FILE_BYTES} byte limit`,
    );
  }

  const fileName = sanitizeOriginalName(originalName);
  const extension = path.extname(fileName).toLowerCase();
  const expectedMime = allowedMimeForExtension(extension);
  if (!expectedMime) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
      "file type is not allowed",
    );
  }

  // Magic-byte inspection: the actual file bytes must match the extension.
  const magic = extensionMatchesMagicBytes(extension, buffer);
  if (!magic.ok) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
      "file content does not match the declared file type",
    );
  }

  // Content-type consistency: never trust the browser-supplied MIME type blindly.
  const providedMime = canonicalizeMime(mimeType);
  if (providedMime && providedMime !== expectedMime) {
    throw new EvidenceError(
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
      "file type does not match the file extension",
    );
  }

  return { fileName, mimeType: expectedMime };
}
