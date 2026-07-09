import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { mockPayRechargeOrder } from "@/lib/services/recharge-service";

export async function POST(_request: Request, { params }: { params: Promise<{ rechargeOrderId: string }> }) {
  try {
    if (process.env.RECHARGE_PAYMENT_PROVIDER !== "mock") {
      return jsonError("模拟支付已关闭", 410, "MOCK_PAYMENT_DISABLED");
    }

    const user = await requireCurrentUser();
    const { rechargeOrderId } = await params;
    const result = await mockPayRechargeOrder(user.id, rechargeOrderId);
    return Response.json(result);
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "支付失败";
    return jsonError(message, 400, "PAY_RECHARGE_ORDER_FAILED");
  }
}
