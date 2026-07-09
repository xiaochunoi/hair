import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { createGenerationOrderWithPhotos, saveSourceAsset } from "@/lib/services/order-service";
import { assertCanReserveGeneration, isInsufficientGenerationEntitlementError } from "@/lib/services/credit-service";
import { serializeJob } from "@/lib/services/job-serializer";
import { PACKAGE_CREDIT_COST } from "@/lib/billing/packages";
import { SOURCE_PHOTO_KINDS } from "@/lib/domain/status";

export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const form = await request.formData();
    const photos = readPhotoFiles(form);
    if (photos.length < 1 || photos.length > 3) {
      throw new Error("请上传 1 到 3 张照片");
    }

    await assertCanReserveGeneration(user.id, PACKAGE_CREDIT_COST);

    const assets = await Promise.all(
      photos.map((file, index) =>
        saveSourceAsset({
          kind: SOURCE_PHOTO_KINDS[Math.min(index, SOURCE_PHOTO_KINDS.length - 1)],
          file,
          userId: user.id,
          originalIndex: index
        })
      )
    );

    const { order, job } = await createGenerationOrderWithPhotos({
      sourceAssetIds: assets.map((asset) => asset.id),
      userId: user.id
    });

    const fullJob = await prisma.generateJob.findUniqueOrThrow({
      where: { id: job.id },
      include: {
        order: true,
        tasks: { include: { outputAsset: true }, orderBy: { imageNo: "asc" } },
        outputs: { include: { asset: true }, orderBy: { imageNo: "asc" } }
      }
    });

    return Response.json({
      order,
      job: serializeJob(fullJob),
      assets
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isInsufficientGenerationEntitlementError(error)) return jsonError(error.message, 402, "INSUFFICIENT_GENERATION_PACKAGE");
    const message = error instanceof Error ? error.message : "创建生成任务失败";
    return jsonError(message, 400, "CREATE_GENERATION_FAILED");
  }
}

function readPhotoFiles(form: FormData) {
  const photos = form.getAll("photos").filter((value): value is File => value instanceof File);
  if (photos.length > 0) return photos;

  const legacy = [form.get("headshot"), form.get("halfBody"), form.get("fullBody")].filter((value): value is File => value instanceof File);
  return legacy;
}
