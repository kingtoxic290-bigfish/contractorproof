import { LocalFilesystemStorageService } from "./LocalFilesystemStorageService";
import { S3StorageService } from "./S3StorageService";
import type { StorageService } from "./StorageService";

function getStorageDriver(): "local" | "s3" {
  const driver = process.env.STORAGE_DRIVER?.toLowerCase().trim();
  if (driver === "s3") return "s3";
  return "local";
}

export function createStorageService(): StorageService {
  const driver = getStorageDriver();

  switch (driver) {
    case "s3":
      return new S3StorageService();
    case "local":
    default:
      return new LocalFilesystemStorageService();
  }
}

export const storageService = createStorageService();