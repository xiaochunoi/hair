import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { readObject } from "@/lib/storage";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ assetId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { assetId } = await params;
    const asset = await prisma.asset.findFirst({ where: { id: assetId, ownerUserId: user.id } });
    if (!asset) return jsonError("资源不存在", 404, "ASSET_NOT_FOUND");
    if (asset.expiresAt && asset.expiresAt.getTime() <= Date.now()) {
      return jsonError("资源已超过保留时间，请重新生成", 410, "ASSET_EXPIRED");
    }
    const bytes = await readObject(asset.objectKey, asset.storageProvider);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": asset.mimeType,
        "content-length": String(bytes.byteLength),
        "cache-control": "private, max-age=300"
      }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "读取资源失败";
    return jsonError(message, 500, "ASSET_READ_FAILED");
  }
}
