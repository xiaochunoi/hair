import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { createRechargeOrder } from "@/lib/services/recharge-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUser();
    const body = await request.json().catch(() => ({}));
    const packageId = String(body.packageId ?? "");
    const result = await createRechargeOrder(user.id, packageId);
    return Response.json(result);
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "创建充值订单失败";
    return jsonError(message, 400, "CREATE_RECHARGE_ORDER_FAILED");
  }
}
