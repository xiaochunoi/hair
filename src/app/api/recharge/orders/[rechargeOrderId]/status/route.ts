import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { getRechargeOrderStatus } from "@/lib/services/recharge-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ rechargeOrderId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { rechargeOrderId } = await params;
    const result = await getRechargeOrderStatus(user.id, rechargeOrderId);
    return Response.json(result);
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "读取充值订单失败";
    return jsonError(message, 400, "GET_RECHARGE_ORDER_STATUS_FAILED");
  }
}
