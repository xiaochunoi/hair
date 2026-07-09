import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { invalidateGenerationJob } from "@/lib/services/order-service";

export async function POST(_request: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { jobId } = await params;
    await invalidateGenerationJob({ jobId, userId: user.id });
    return Response.json({ ok: true });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "生成任务失效失败";
    return jsonError(message, message === "生成任务不存在" ? 404 : 500, "JOB_INVALIDATE_FAILED");
  }
}
