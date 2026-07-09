import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError, publicAssetUrl } from "@/lib/http";
import { serializeJob } from "@/lib/services/job-serializer";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { orderId } = await params;
    const order = await prisma.order.findFirst({
      where: { id: orderId, userId: user.id },
      include: {
        headshotAsset: true,
        halfBodyAsset: true,
        fullBodyAsset: true,
        payments: { orderBy: { createdAt: "desc" } },
        jobs: {
          include: {
            tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" } },
            outputs: { include: { asset: true }, orderBy: { imageNo: "asc" } }
          }
        }
      }
    });
    if (!order) return jsonError("订单不存在", 404, "ORDER_NOT_FOUND");

    return Response.json({
      ...order,
      assets: {
        headshot: order.headshotAssetId ? publicAssetUrl(order.headshotAssetId) : null,
        halfBody: order.halfBodyAssetId ? publicAssetUrl(order.halfBodyAssetId) : null,
        fullBody: order.fullBodyAssetId ? publicAssetUrl(order.fullBodyAssetId) : null,
        sources: readSourceAssetIds(order.sourceAssetsJson).map((assetId) => ({ assetId, url: publicAssetUrl(assetId) }))
      },
      jobs: order.jobs.map((job) => serializeJob(job))
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "读取订单失败";
    return jsonError(message, 500, "ORDER_READ_FAILED");
  }
}

function readSourceAssetIds(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (item && typeof item === "object" && "assetId" in item && typeof item.assetId === "string") return item.assetId;
      return null;
    })
    .filter((assetId): assetId is string => Boolean(assetId));
}
