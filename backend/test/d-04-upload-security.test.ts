import { describe, expect, it, vi } from "vitest";
import {
  detectMagicBytes,
  isLikelyText,
  isValidOfficePackage,
  magicBytesForExtension,
  zipEntryNames,
} from "../src/services/evidence/magicBytes";
import {
  validateUploadBuffer,
  sanitizeOriginalName,
} from "../src/services/evidence/validation";
import {
  EVIDENCE_ERROR_CODES,
  EvidenceError,
} from "../src/services/evidence/errors";
import { hashEvidenceBytes } from "../src/services/evidence/hash";
import { EVIDENCE_MAX_FILE_BYTES } from "../src/services/evidence/config";
import { scanOrReject, isScannerAvailable } from "../src/services/scanner";
import { ClamavScanner } from "../src/services/scanner/ClamavScanner";

const envMock = vi.hoisted(() => ({ nodeEnv: "test" as const }));
vi.mock("../../config/env", () => ({ env: envMock }));

const EICAR =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const PDF_HEADER = Buffer.from([0x25, 0x50, 0x44, 0x46]);
const GIF_HEADER = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
const TIFF_LE_HEADER = Buffer.from([0x49, 0x49, 0x2a, 0x00]);
const WEBP_HEADER = Buffer.concat([
  Buffer.from([0x52, 0x49, 0x46, 0x46]),
  Buffer.alloc(4),
  Buffer.from([0x57, 0x45, 0x42, 0x50]),
]);
const DOCX_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/**
 * Minimal ZIP writer producing local-file-header sequences readable by
 * zipEntryNames. Stored (uncompressed) entries, no central directory.
 */
function zipOf(entries: [name: string, content: string | Buffer][]): Buffer {
  const parts: Buffer[] = [];
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    header.writeUInt16LE(20, 4); // version needed to extract
    header.writeUInt16LE(0, 6); // general purpose bit flag
    header.writeUInt16LE(0, 8); // compression method (stored)
    header.writeUInt16LE(0, 10); // last mod file time
    header.writeUInt16LE(0, 12); // last mod file date
    header.writeUInt32LE(0, 14); // crc-32
    header.writeUInt32LE(data.length, 18); // compressed size
    header.writeUInt32LE(data.length, 22); // uncompressed size
    header.writeUInt16LE(nameBuf.length, 26); // file name length
    header.writeUInt16LE(0, 28); // extra field length
    parts.push(header, nameBuf, data);
  }
  return Buffer.concat(parts);
}

const CONTENT_TYPES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types></Types>';
const WORD_DOCUMENT_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"></w:document>';
const XL_WORKBOOK_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"></workbook>';

function validOfficeDocx(): Buffer {
  return zipOf([
    ["[Content_Types].xml", CONTENT_TYPES_XML],
    ["word/document.xml", WORD_DOCUMENT_XML],
  ]);
}

function validOfficeXlsx(): Buffer {
  return zipOf([
    ["[Content_Types].xml", CONTENT_TYPES_XML],
    ["xl/workbook.xml", XL_WORKBOOK_XML],
  ]);
}

function misleadingDocx(): Buffer {
  // A genuine ZIP, but no Office Open XML package structure.
  return zipOf([
    ["random.txt", "hello"],
    ["data.bin", Buffer.from([0x00, 0x01, 0x02])],
  ]);
}

function misleadingXlsx(): Buffer {
  return misleadingDocx();
}

function malformedDocx(): Buffer {
  // ZIP signature followed by truncated/garbage local header.
  return Buffer.concat([DOCX_HEADER, Buffer.alloc(8, 0), Buffer.from("not-a-real-entry")]);
}

function validJpeg(): Buffer {
  return Buffer.concat([JPEG_HEADER, Buffer.alloc(1000)]);
}
function validPng(): Buffer {
  return Buffer.concat([PNG_HEADER, Buffer.alloc(1000)]);
}
function validPdf(): Buffer {
  return Buffer.concat([PDF_HEADER, Buffer.alloc(1000)]);
}
function validGif(): Buffer {
  return Buffer.concat([GIF_HEADER, Buffer.alloc(1000)]);
}
function validTiff(): Buffer {
  return Buffer.concat([TIFF_LE_HEADER, Buffer.alloc(1000)]);
}
function validWebp(): Buffer {
  return WEBP_HEADER;
}
function validDocx(): Buffer {
  return Buffer.concat([DOCX_HEADER, Buffer.alloc(1000)]);
}

function expectErrorCode(fn: () => unknown, code: string) {
  try {
    fn();
    throw new Error("expected to throw");
  } catch (error) {
    expect(error).toBeInstanceOf(EvidenceError);
    expect((error as EvidenceError).code).toBe(code);
  }
}

describe("D-04: magic-byte inspection", () => {
  it("detects JPEG magic bytes", () => {
    expect(detectMagicBytes(validJpeg())).toBe(".jpg");
  });

  it("detects PNG magic bytes", () => {
    expect(detectMagicBytes(validPng())).toBe(".png");
  });

  it("detects PDF magic bytes", () => {
    expect(detectMagicBytes(validPdf())).toBe(".pdf");
  });

  it("detects GIF magic bytes", () => {
    expect(detectMagicBytes(validGif())).toBe(".gif");
  });

  it("detects TIFF magic bytes", () => {
    expect(detectMagicBytes(validTiff())).toBe(".tif");
  });

  it("detects WEBP magic bytes", () => {
    expect(detectMagicBytes(validWebp())).toBe(".webp");
  });

  it("detects DOCX magic bytes", () => {
    expect(detectMagicBytes(validDocx())).toBe(".docx");
  });

  it("returns undefined for unknown magic bytes", () => {
    expect(detectMagicBytes(Buffer.from("not-a-real-file"))).toBeUndefined();
  });

  it("returns undefined for random bytes", () => {
    expect(detectMagicBytes(Buffer.from([0x00, 0x01, 0x02, 0x03]))).toBeUndefined();
  });

  it("identifies text files as likely text", () => {
    expect(isLikelyText(Buffer.from("hello world\nthis is text"))).toBe(true);
    expect(isLikelyText(Buffer.from("csv,header,row\n1,2,3"))).toBe(true);
  });

  it("identifies binary files as not likely text", () => {
    expect(isLikelyText(validJpeg())).toBe(false);
    expect(isLikelyText(Buffer.from([0x00, 0x01, 0x02, 0xff, 0xfe]))).toBe(false);
  });

  it("returns magic bytes for known extensions", () => {
    expect(magicBytesForExtension(".pdf")).toBeDefined();
    expect(magicBytesForExtension(".exe")).toBeUndefined();
  });
});

describe("D-04: Office Open XML package validation", () => {
  it("lists ZIP entry names from a local-header sequence", () => {
    const names = zipEntryNames(
      zipOf([
        ["[Content_Types].xml", CONTENT_TYPES_XML],
        ["word/document.xml", WORD_DOCUMENT_XML],
      ]),
    );
    expect(names).toEqual(["[Content_Types].xml", "word/document.xml"]);
  });

  it("returns an empty list for a non-ZIP buffer", () => {
    expect(zipEntryNames(Buffer.from("not-a-zip"))).toEqual([]);
    expect(zipEntryNames(Buffer.alloc(0))).toEqual([]);
  });

  it("accepts a valid DOCX package", () => {
    expect(isValidOfficePackage(validOfficeDocx(), ".docx")).toBe(true);
  });

  it("accepts a valid XLSX package", () => {
    expect(isValidOfficePackage(validOfficeXlsx(), ".xlsx")).toBe(true);
  });

  it("rejects a DOCX package missing [Content_Types].xml", () => {
    expect(
      isValidOfficePackage(zipOf([["word/document.xml", WORD_DOCUMENT_XML]]), ".docx"),
    ).toBe(false);
  });

  it("rejects a DOCX package missing the word/ directory", () => {
    expect(
      isValidOfficePackage(
        zipOf([["[Content_Types].xml", CONTENT_TYPES_XML], ["docProps/core.xml", "x"]]),
        ".docx",
      ),
    ).toBe(false);
  });

  it("rejects an XLSX package missing the xl/ directory", () => {
    expect(
      isValidOfficePackage(
        zipOf([["[Content_Types].xml", CONTENT_TYPES_XML], ["docProps/core.xml", "x"]]),
        ".xlsx",
      ),
    ).toBe(false);
  });

  it("rejects malformed ZIP data as an Office package", () => {
    expect(isValidOfficePackage(malformedDocx(), ".docx")).toBe(false);
    expect(isValidOfficePackage(malformedDocx(), ".xlsx")).toBe(false);
  });

  it("does not treat non-Office extensions as Office packages", () => {
    expect(isValidOfficePackage(validOfficeDocx(), ".pdf")).toBe(true);
  });
});

describe("D-04: file validation", () => {
  it("accepts valid JPEG", () => {
    const result = validateUploadBuffer(validJpeg(), "photo.jpg", "image/jpeg");
    expect(result.fileName).toBe("photo.jpg");
    expect(result.mimeType).toBe("image/jpeg");
  });

  it("accepts valid PNG", () => {
    const result = validateUploadBuffer(validPng(), "photo.png", "image/png");
    expect(result.fileName).toBe("photo.png");
    expect(result.mimeType).toBe("image/png");
  });

  it("accepts valid PDF", () => {
    const result = validateUploadBuffer(validPdf(), "doc.pdf", "application/pdf");
    expect(result.fileName).toBe("doc.pdf");
    expect(result.mimeType).toBe("application/pdf");
  });

  it("accepts valid GIF", () => {
    const result = validateUploadBuffer(validGif(), "anim.gif", "image/gif");
    expect(result.fileName).toBe("anim.gif");
    expect(result.mimeType).toBe("image/gif");
  });

  it("accepts valid DOCX", () => {
    const result = validateUploadBuffer(
      validOfficeDocx(),
      "document.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(result.fileName).toBe("document.docx");
  });

  it("accepts valid XLSX", () => {
    const result = validateUploadBuffer(
      validOfficeXlsx(),
      "workbook.xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(result.fileName).toBe("workbook.xlsx");
  });

  it("rejects an arbitrary ZIP renamed as DOCX", () => {
    expectErrorCode(
      () =>
        validateUploadBuffer(
          misleadingDocx(),
          "document.docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
    );
  });

  it("rejects an arbitrary ZIP renamed as XLSX", () => {
    expectErrorCode(
      () =>
        validateUploadBuffer(
          misleadingXlsx(),
          "workbook.xlsx",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ),
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
    );
  });

  it("rejects a malformed ZIP as DOCX", () => {
    expectErrorCode(
      () =>
        validateUploadBuffer(
          malformedDocx(),
          "document.docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
    );
  });

  it("rejects empty file", () => {
    expectErrorCode(
      () => validateUploadBuffer(Buffer.alloc(0), "empty.jpg", "image/jpeg"),
      EVIDENCE_ERROR_CODES.FILE_EMPTY,
    );
  });

  it("rejects oversized file", () => {
    expectErrorCode(
      () =>
        validateUploadBuffer(
          Buffer.alloc(EVIDENCE_MAX_FILE_BYTES + 1, 1),
          "big.jpg",
          "image/jpeg",
        ),
      EVIDENCE_ERROR_CODES.FILE_TOO_LARGE,
    );
  });

  it("rejects extension/MIME mismatch", () => {
    expectErrorCode(
      () =>
        validateUploadBuffer(validJpeg(), "photo.jpg", "application/pdf"),
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
    );
  });

  it("rejects renamed executable (.exe masquerading as .jpg)", () => {
    const exeBytes = Buffer.from("MZ\x90\x00");
    expectErrorCode(
      () => validateUploadBuffer(exeBytes, "photo.jpg", "image/jpeg"),
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
    );
  });

  it("rejects PDF content with .jpg extension", () => {
    expectErrorCode(
      () => validateUploadBuffer(validPdf(), "fake.jpg", "image/jpeg"),
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
    );
  });

  it("rejects disallowed extension", () => {
    expectErrorCode(
      () =>
        validateUploadBuffer(
          Buffer.from("x"),
          "payload.exe",
          "application/octet-stream",
        ),
      EVIDENCE_ERROR_CODES.FILE_TYPE_NOT_ALLOWED,
    );
  });

  it("neutralizes path traversal in filename via sanitization", () => {
    const result = validateUploadBuffer(
      validJpeg(),
      "../../../etc/passwd.jpg",
      "image/jpeg",
    );
    expect(result.fileName).toBe("passwd.jpg");
  });

  it("sanitizes path traversal out of originalName", () => {
    expect(sanitizeOriginalName("../../../etc/passwd.jpg")).toBe("passwd.jpg");
    expect(sanitizeOriginalName("folder\\nested\\site.png")).toBe("site.png");
  });

  it("calculates SHA-256 from raw bytes", () => {
    const bytes = Buffer.from("canonical-evidence-bytes");
    const digest = hashEvidenceBytes(bytes);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(hashEvidenceBytes(bytes)).toBe(digest);
    expect(hashEvidenceBytes(Buffer.from("different"))).not.toBe(digest);
  });
});

describe("D-04: malware scanning", () => {
  const SCAN_TIMEOUT = 30_000;

  it("reports scanner availability", async () => {
    const available = await isScannerAvailable();
    expect(typeof available).toBe("boolean");
  }, SCAN_TIMEOUT);

  it("detects EICAR test sample as infected", async () => {
    const scanner = new ClamavScanner();
    const available = await scanner.isAvailable();
    if (!available) {
      return;
    }
    const result = await scanner.scan(Buffer.from(EICAR), "eicar.com");
    expect(result.scanned).toBe(true);
    expect(result.infected).toBe(true);
    expect(result.threat).toBeDefined();
  }, SCAN_TIMEOUT);

  it("reports clean file as not infected", async () => {
    const scanner = new ClamavScanner();
    const available = await scanner.isAvailable();
    if (!available) {
      return;
    }
    const result = await scanner.scan(validPdf(), "clean.pdf");
    expect(result.scanned).toBe(true);
    expect(result.infected).toBe(false);
  }, SCAN_TIMEOUT);

  it("scanOrReject returns scanned result for clean file", async () => {
    const decision = await scanOrReject(validPdf(), "clean.pdf");
    if (decision.scanned) {
      expect(decision.infected).toBe(false);
    }
  }, SCAN_TIMEOUT);

  it("scanOrReject detects infected EICAR", async () => {
    const scanner = new ClamavScanner();
    const available = await scanner.isAvailable();
    if (!available) {
      return;
    }
    const decision = await scanOrReject(Buffer.from(EICAR), "eicar.com");
    expect(decision.scanned).toBe(true);
    expect(decision.infected).toBe(true);
  }, SCAN_TIMEOUT);

  it("scanOrReject fails closed when scanner unavailable in production", async () => {
    envMock.nodeEnv = "production";
    try {
      const scanner = new ClamavScanner();
      const available = await scanner.isAvailable();
      if (!available) {
        const decision = await scanOrReject(Buffer.from("clean"), "clean.pdf");
        expect(decision.scanned).toBe(false);
        expect(decision.skippedReason).toContain("production_fail_closed");
      }
    } finally {
      envMock.nodeEnv = "test";
    }
  }, SCAN_TIMEOUT);

  it("scanOrReject skips scanning when scanner unavailable in development", async () => {
    envMock.nodeEnv = "development";
    try {
      const scanner = new ClamavScanner();
      const available = await scanner.isAvailable();
      if (!available) {
        const decision = await scanOrReject(Buffer.from("clean"), "clean.pdf");
        expect(decision.scanned).toBe(false);
        expect(decision.skippedReason).toContain("development_skip");
      }
    } finally {
      envMock.nodeEnv = "test";
    }
  }, SCAN_TIMEOUT);
});
