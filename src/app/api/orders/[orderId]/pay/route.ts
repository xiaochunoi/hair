import { NextRequest } from "next/server";
import { isAuthRequiredError, requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/db/prisma";
import { jsonError } from "@/lib/http";
import { markOrderPaidAndStartJob } from "@/lib/services/order-service";

export async function POST(_request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const user = await requireCurrentUser();
    const { orderId } = await params;
    const order = await prisma.order.findFirst({ where: { id: orderId, userId: user.id } });
    if (!order) return jsonError("订单不存在", 404, "ORDER_NOT_FOUND");

    const result = await markOrderPaidAndStartJob(orderId);
    return Response.json(result);
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    const message = error instanceof Error ? error.message : "支付失败";
    return jsonError(message, 400, "PAYMENT_FAILED");
  }
}
