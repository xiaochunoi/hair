import type { StorageProviderName } from "@/lib/storage/types";
import { cosStorageProvider } from "@/lib/storage/cos-storage";
import { localStorageProvider } from "@/lib/storage/local-storage";

export type { ObjectStorage, PutObjectOptions, StorageProviderName, StoredObject } from "@/lib/storage/types";

export function getStorageProvider(provider = getDefaultStorageProviderName()) {
  if (provider === "tencent-cos") return cosStorageProvider;
  return localStorageProvider;
}

export function getDefaultStorageProviderName(): StorageProviderName {
  if (process.env.STORAGE_PROVIDER === "tencent-cos") return "tencent-cos";
  if (process.env.TENCENT_COS_BUCKET || process.env.COS_BUCKET) return "tencent-cos";
  return "local";
}

export async function putObject(objectKey: string, data: Buffer | string, options?: { contentType?: string }) {
  return getStorageProvider().putObject(objectKey, data, options);
}

export async function readObject(objectKey: string, provider?: string) {
  return getStorageProvider(normalizeProvider(provider)).readObject(objectKey);
}

export async function objectExists(objectKey: string, provider?: string) {
  return getStorageProvider(normalizeProvider(provider)).objectExists(objectKey);
}

export async function deleteObject(objectKey: string, provider?: string) {
  const storage = getStorageProvider(normalizeProvider(provider));
  if (!storage.deleteObject) return;
  await storage.deleteObject(objectKey);
}

function normalizeProvider(provider?: string | null): StorageProviderName {
  return provider === "tencent-cos" ? "tencent-cos" : "local";
}
