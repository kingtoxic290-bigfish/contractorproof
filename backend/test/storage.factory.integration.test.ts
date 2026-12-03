import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStorageService, storageService } from "../src/services/storage";
import { LocalFilesystemStorageService } from "../src/services/storage/LocalFilesystemStorageService";

describe("Storage Factory - Local Driver Integration", () => {
  let storageDir = "";

  afterEach(async () => {
    if (storageDir) {
      await rm(storageDir, { recursive: true, force: true });
      storageDir = "";
    }
    delete process.env.STORAGE_DRIVER;
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET;
  });

  it("default storageService is LocalFilesystemStorageService", () => {
    expect(storageService).toBeInstanceOf(LocalFilesystemStorageService);
  });

  it("createStorageService returns LocalFilesystemStorageService by default", () => {
    const service = createStorageService();
    expect(service).toBeInstanceOf(LocalFilesystemStorageService);
  });

  it("createStorageService with STORAGE_DRIVER=local returns LocalFilesystemStorageService", () => {
    process.env.STORAGE_DRIVER = "local";
    const service = createStorageService();
    expect(service).toBeInstanceOf(LocalFilesystemStorageService);
  });

  it("local storage save/read/remove works through factory", async () => {
    storageDir = await mkdtemp(path.join(os.tmpdir(), "cp-factory-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.STORAGE_PATH = storageDir;

    // Re-import to pick up new env
    vi.resetModules();
    const { createStorageService: createService } = await import("../src/services/storage");
    const service = createService();

    const stored = await service.save({
      originalName: "test.jpg",
      buffer: Buffer.from("factory-test-bytes"),
      mimeType: "image/jpeg",
    });

    expect(stored.storageKey).toMatch(/^[0-9a-f-]{36}\.jpg$/i);
    expect(stored.sizeBytes).toBe(18);

    const read = await service.read(stored.storageKey);
    expect(read.equals(Buffer.from("factory-test-bytes"))).toBe(true);

    await service.remove(stored.storageKey);
    await expect(service.read(stored.storageKey)).rejects.toThrow();
  });
});