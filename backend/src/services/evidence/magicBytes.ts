const MAGIC_BYTES: Record<string, Buffer[]> = {
  ".pdf": [Buffer.from([0x25, 0x50, 0x44, 0x46])], // %PDF
  ".jpg": [Buffer.from([0xff, 0xd8, 0xff])],
  ".jpeg": [Buffer.from([0xff, 0xd8, 0xff])],
  ".png": [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ".webp": [
    Buffer.from([0x52, 0x49, 0x46, 0x46]), // RIFF
    Buffer.from([0x57, 0x45, 0x42, 0x50]), // WEBP at offset 8
  ],
  ".tif": [
    Buffer.from([0x49, 0x49, 0x2a, 0x00]), // little-endian TIFF
    Buffer.from([0x4d, 0x4d, 0x00, 0x2a]), // big-endian TIFF
  ],
  ".tiff": [
    Buffer.from([0x49, 0x49, 0x2a, 0x00]),
    Buffer.from([0x4d, 0x4d, 0x00, 0x2a]),
  ],
  ".gif": [Buffer.from([0x47, 0x49, 0x46, 0x38])], // GIF8
  ".docx": [Buffer.from([0x50, 0x4b, 0x03, 0x04])], // ZIP / OOXML
  ".xlsx": [Buffer.from([0x50, 0x4b, 0x03, 0x04])], // ZIP / OOXML
};

function startsWith(buffer: Buffer, prefix: Buffer): boolean {
  if (buffer.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (buffer[i] !== prefix[i]) return false;
  }
  return true;
}

export function detectMagicBytes(buffer: Buffer): string | undefined {
  const lowerBuffer = buffer;
  for (const [extension, signatures] of Object.entries(MAGIC_BYTES)) {
    for (const signature of signatures) {
      if (startsWith(lowerBuffer, signature)) {
        return extension;
      }
    }
    // WEBP: RIFF at start, WEBP at offset 8
    if (extension === ".webp" && lowerBuffer.length >= 12) {
      if (
        startsWith(lowerBuffer, Buffer.from([0x52, 0x49, 0x46, 0x46])) &&
        startsWith(
          lowerBuffer.subarray(8),
          Buffer.from([0x57, 0x45, 0x42, 0x50]),
        )
      ) {
        return ".webp";
      }
    }
  }
  return undefined;
}

export function isLikelyText(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  const sampleSize = Math.min(buffer.length, 4096);
  let nullBytes = 0;
  let highBytes = 0;
  for (let i = 0; i < sampleSize; i++) {
    const b = buffer[i];
    if (b === 0) nullBytes++;
    if (b > 127) highBytes++;
  }
  const nullRatio = nullBytes / sampleSize;
  const highRatio = highBytes / sampleSize;
  return nullRatio < 0.05 && highRatio < 0.30;
}

export function getExtension(originalName: string): string {
  return originalName.toLowerCase().replace(/.*\./, ".");
}

export function magicBytesForExtension(extension: string): Buffer[] | undefined {
  return MAGIC_BYTES[extension.toLowerCase()];
}

/**
 * Lists the entry names of a ZIP/OOXML container by walking its local file
 * headers. No dependency on an external ZIP library.
 *
 * Returns an empty list for buffers that are not a well-formed ZIP sequence.
 */
export function zipEntryNames(buffer: Buffer): string[] {
  const names: string[] = [];
  let offset = 0;
  const length = buffer.length;

  while (offset + 30 <= length) {
    const signature = buffer.readUInt32LE(offset);
    // 0x04034b50 == "PK\x03\x04" local file header signature.
    if (signature !== 0x04034b50) break;

    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const compressedSize = buffer.readUInt32LE(offset + 18);

    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLength;
    const dataEnd = nameEnd + extraLength + compressedSize;
    if (nameEnd > length || dataEnd > length) break;

    if (nameLength > 0) {
      names.push(buffer.subarray(nameStart, nameEnd).toString("utf8"));
    }

    // Guard against malformed entries that would not advance the offset.
    const advance = dataEnd - offset;
    if (advance <= 0) break;
    offset = dataEnd;
  }

  return names;
}

const OFFICE_PACKAGE_REQUIREMENTS: Record<string, {
  contentTypes: string;
  directory: string;
}> = {
  ".docx": { contentTypes: "[Content_Types].xml", directory: "word/" },
  ".xlsx": { contentTypes: "[Content_Types].xml", directory: "xl/" },
};

/**
 * Confirms a DOCX/XLSX buffer is a genuine Office Open XML package, not an
 * arbitrary ZIP renamed with an Office extension. A valid package must
 * contain [Content_Types].xml and at least one entry under the expected
 * main part directory (word/ for DOCX, xl/ for XLSX).
 */
export function isValidOfficePackage(buffer: Buffer, extension: string): boolean {
  const requirement = OFFICE_PACKAGE_REQUIREMENTS[extension.toLowerCase()];
  if (!requirement) return true;

  const names = zipEntryNames(buffer);
  if (!names.includes(requirement.contentTypes)) return false;
  return names.some((name) => name.startsWith(requirement.directory));
}
