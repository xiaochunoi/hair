import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ObjectStorage, PutObjectOptions } from "@/lib/storage/types";

const storageRoot = path.resolve(process.env.LOCAL_STORAGE_DIR ?? "./storage");

export const localStorageProvider: ObjectStorage = {
  provider: "local",
  putObject: putLocalObject,
  readObject: readLocalObject,
  objectExists,
  deleteObject: deleteLocalObject
};

export function getStorageRoot() {
  return storageRoot;
}

export function safeStoragePath(objectKey: string) {
  const resolved = path.resolve(storageRoot, objectKey);
  if (!resolved.startsWith(storageRoot)) {
    throw new Error("Invalid storage object key");
  }
  return resolved;
}

export async function putLocalObject(objectKey: string, data: Buffer | string, _options?: PutObjectOptions) {
  const fullPath = safeStoragePath(objectKey);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, data);
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
  return {
    storageProvider: "local" as const,
    objectKey,
    sizeBytes: buffer.byteLength,
    sha256: createHash("sha256").update(buffer).digest("hex")
  };
}

export async function readLocalObject(objectKey: string) {
  return readFile(safeStoragePath(objectKey));
}

export async function objectExists(objectKey: string) {
  try {
    await stat(safeStoragePath(objectKey));
    return true;
  } catch {
    return false;
  }
}

export async function deleteLocalObject(objectKey: string) {
  await rm(safeStoragePath(objectKey), { force: true });
}

export function extensionFromMime(mimeType: string) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/svg+xml") return "svg";
  return "jpg";
}
