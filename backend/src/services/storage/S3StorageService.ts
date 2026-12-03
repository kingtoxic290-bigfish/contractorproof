import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { randomUUID } from "crypto";
import path from "path";
import type { StorageService, StoredFile } from "./StorageService";

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Missing required S3 configuration: ${name}`);
  }
  return value.trim();
}

function getS3Client(): S3Client {
  // Backblaze B2 configuration
  const b2KeyId = process.env.B2_KEY_ID?.trim();
  const b2AppKey = process.env.B2_APP_KEY?.trim();
  const b2Region = process.env.B2_REGION?.trim() || "us-east-005";
  const b2Endpoint = process.env.B2_ENDPOINT?.trim() || `https://s3.${b2Region}.backblazeb2.com`;

  // Cloudflare R2 configuration (fallback for backward compatibility)
  const r2AccountId = process.env.R2_ACCOUNT_ID?.trim();
  const r2AccessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const r2SecretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  // Determine which provider to use based on available credentials
  if (b2KeyId && b2AppKey) {
    // Backblaze B2
    return new S3Client({
      region: b2Region,
      endpoint: b2Endpoint,
      credentials: {
        accessKeyId: b2KeyId,
        secretAccessKey: b2AppKey,
      },
    });
  }

  if (r2AccountId && r2AccessKeyId && r2SecretAccessKey) {
    // Cloudflare R2 (legacy support)
    return new S3Client({
      region: "auto",
      endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: r2AccessKeyId,
        secretAccessKey: r2SecretAccessKey,
      },
    });
  }

  // No valid S3-compatible configuration found
  const missing: string[] = [];
  if (!b2KeyId) missing.push("B2_KEY_ID");
  if (!b2AppKey) missing.push("B2_APP_KEY");
  if (!r2AccountId) missing.push("R2_ACCOUNT_ID");
  if (!r2AccessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!r2SecretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  throw new Error(`Missing required S3 configuration. For Backblaze B2: ${missing.filter(m => m.startsWith("B2")).join(", ") || "B2_KEY_ID, B2_APP_KEY"}. For Cloudflare R2: ${missing.filter(m => m.startsWith("R2")).join(", ") || "R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY"}.`);
}

function getBucket(): string {
  // Backblaze B2 bucket
  const b2Bucket = process.env.B2_BUCKET?.trim();
  if (b2Bucket) return b2Bucket;

  // Cloudflare R2 bucket (legacy)
  const r2Bucket = process.env.R2_BUCKET?.trim();
  if (r2Bucket) return r2Bucket;

  throw new Error("Missing required S3 configuration: B2_BUCKET (or R2_BUCKET for legacy R2)");
}

export class S3StorageService implements StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    this.client = getS3Client();
    this.bucket = getBucket();
  }

  async save(params: {
    originalName: string;
    buffer: Buffer;
    mimeType: string;
  }): Promise<StoredFile> {
    const baseName = path.basename(
      String(params.originalName ?? "").replaceAll("\0", "").replaceAll("\\", "/"),
    );
    const rawExtension = path.extname(baseName).toLowerCase();
    const extension = /^\.[a-z0-9]{1,10}$/.test(rawExtension) ? rawExtension : "";
    const storageKey = `${randomUUID()}${extension}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: params.buffer,
        ContentType: params.mimeType,
      }),
    );

    return {
      storageKey,
      sizeBytes: params.buffer.length,
    };
  }

  async read(storageKey: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: path.basename(storageKey),
      }),
    );

    if (!response.Body) {
      throw new Error("Empty response body");
    }

    const chunks: Uint8Array[] = [];
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }

    return Buffer.concat(chunks);
  }

  async remove(storageKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: path.basename(storageKey),
      }),
    ).catch((error) => {
      if (error.name !== "NotFound" && error.$metadata?.httpStatusCode !== 404) {
        throw error;
      }
    });
  }
}