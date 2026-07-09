export type StorageProviderName = "local" | "tencent-cos";

export type PutObjectOptions = {
  contentType?: string;
};

export type StoredObject = {
  storageProvider: StorageProviderName;
  objectKey: string;
  sizeBytes: number;
  sha256: string;
};

export type ObjectStorage = {
  provider: StorageProviderName;
  putObject(objectKey: string, data: Buffer | string, options?: PutObjectOptions): Promise<StoredObject>;
  readObject(objectKey: string): Promise<Buffer>;
  objectExists(objectKey: string): Promise<boolean>;
  deleteObject?(objectKey: string): Promise<void>;
  getSignedReadUrl?(objectKey: string, expiresInSeconds?: number): Promise<string>;
};
