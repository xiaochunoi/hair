import { createHash } from "node:crypto";
import COS from "cos-nodejs-sdk-v5";
import type { ObjectStorage, PutObjectOptions } from "@/lib/storage/types";

let client: COS | null = null;

export const cosStorageProvider: ObjectStorage = {
  provider: "tencent-cos",
  async putObject(objectKey: string, data: Buffer | string, options?: PutObjectOptions) {
    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
    await getCosClient().putObject({
      Bucket: getBucket(),
      Region: getRegion(),
      Key: normalizeCosKey(objectKey),
      Body: buffer,
      ContentType: options?.contentType
    });
    return {
      storageProvider: "tencent-cos",
      objectKey,
      sizeBytes: buffer.byteLength,
      sha256: createHash("sha256").update(buffer).digest("hex")
    };
  },
  async readObject(objectKey: string) {
    const result = await getCosClient().getObject({
      Bucket: getBucket(),
      Region: getRegion(),
      Key: normalizeCosKey(objectKey)
    });
    const body = result.Body as unknown;
    if (Buffer.isBuffer(body)) return body;
    if (typeof body === "string") return Buffer.from(body);
    if (body instanceof Uint8Array) return Buffer.from(body);
    throw new Error("COS 返回了无法识别的对象内容");
  },
  async objectExists(objectKey: string) {
    try {
      await getCosClient().headObject({ Bucket: getBucket(), Region: getRegion(), Key: normalizeCosKey(objectKey) });
      return true;
    } catch {
      return false;
    }
  },
  async deleteObject(objectKey: string) {
    await getCosClient().deleteObject({ Bucket: getBucket(), Region: getRegion(), Key: normalizeCosKey(objectKey) });
  },
  async getSignedReadUrl(objectKey: string, expiresInSeconds = Number(process.env.COS_SIGNED_URL_TTL_SECONDS ?? 300)) {
    return getCosClient().getObjectUrl({
      Bucket: getBucket(),
      Region: getRegion(),
      Key: normalizeCosKey(objectKey),
      Sign: true,
      Expires: expiresInSeconds
    });
  }
};

function getCosClient() {
  if (client) return client;
  const secretId = process.env.TENCENT_COS_SECRET_ID ?? process.env.COS_SECRET_ID;
  const secretKey = process.env.TENCENT_COS_SECRET_KEY ?? process.env.COS_SECRET_KEY;
  if (!secretId || !secretKey) {
    throw new Error("缺少 TENCENT_COS_SECRET_ID/COS_SECRET_ID 或 TENCENT_COS_SECRET_KEY/COS_SECRET_KEY");
  }
  client = new COS({ SecretId: secretId, SecretKey: secretKey });
  return client;
}

function getBucket() {
  const bucket = process.env.TENCENT_COS_BUCKET ?? process.env.COS_BUCKET;
  if (!bucket) throw new Error("缺少 TENCENT_COS_BUCKET 或 COS_BUCKET");
  return bucket;
}

function getRegion() {
  const region = process.env.TENCENT_COS_REGION ?? process.env.COS_REGION;
  if (!region) throw new Error("缺少 TENCENT_COS_REGION 或 COS_REGION");
  return region;
}

function normalizeCosKey(objectKey: string) {
  const prefix = (process.env.TENCENT_COS_PREFIX ?? process.env.COS_PREFIX ?? "").replace(/^\/+|\/+$/g, "");
  const key = objectKey.replace(/^\/+/, "");
  return prefix ? `${prefix}/${key}` : key;
}
