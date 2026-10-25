import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { ActiveGenerationError, createGenerationOrderWithPhotos, saveSourceAsset } from "@/lib/services/order-service";
import { assertCanReserveGeneration, isInsufficientGenerationEntitlementError } from "@/lib/services/credit-service";
import { serializeJob } from "@/lib/services/job-serializer";
import { PACKAGE_CREDIT_COST } from "@/lib/billing/packages";
import { SOURCE_PHOTO_KINDS, type SourcePhotoKind } from "@/lib/domain/status";
import { isGenerationMaintenanceEnabled } from "@/lib/generation/maintenance";

export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    if (await isGenerationMaintenanceEnabled()) {
      return jsonError("系统正在更新，当前已暂停创建新的生成任务。", 503, "GENERATION_MAINTENANCE");
    }
    const form = await request.formData();
    const stylingGender = form.get("stylingGender") ?? "male";
    if (stylingGender !== "male" && stylingGender !== "female") {
      throw new Error("请选择男士或女士形象方案。");
    }
    const photos = readPhotoFiles(form);
    if (photos.length !== 2) {
      throw new Error("必须上传两张照片：大头照和全身照各一张。");
    }

    await assertCanReserveGeneration(user.id, PACKAGE_CREDIT_COST);

    const assets = await Promise.all(
      photos.map(({ file, kind }, index) =>
        saveSourceAsset({
          kind,
          file,
          userId: user.id,
          originalIndex: index
        })
      )
    );

    const { order, job } = await createGenerationOrderWithPhotos({
      sourceAssetIds: assets.map((asset) => asset.id),
      userId: user.id,
      stylingGender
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
    if (error instanceof ActiveGenerationError) return jsonError(error.message, 409, "ACTIVE_GENERATION_EXISTS");
    if (isInsufficientGenerationEntitlementError(error)) return jsonError(error.message, 402, "INSUFFICIENT_GENERATION_PACKAGE");
    const message = error instanceof Error ? error.message : "创建生成任务失败";
    return jsonError(message, 400, "CREATE_GENERATION_FAILED");
  }
}

function readPhotoFiles(form: FormData): { file: File; kind: SourcePhotoKind }[] {
  const headshot = form.get("headshot");
  const fullBody = form.get("fullBody");
  if (form.getAll("headshot").length !== 1 || form.getAll("fullBody").length !== 1
    || !(headshot instanceof File) || !headshot.size || !(fullBody instanceof File) || !fullBody.size) {
    throw new Error("必须上传两张照片：大头照和全身照各一张。");
  }
  return [
    { file: headshot, kind: SOURCE_PHOTO_KINDS[0] },
    { file: fullBody, kind: SOURCE_PHOTO_KINDS[2] }
  ];
}
