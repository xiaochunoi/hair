import { completeAlipayRechargePayment } from "@/lib/services/recharge-service";
import { isAlipayPaidStatus, validateAlipayNotifyIdentity, verifyAlipayNotify } from "@/lib/payment/alipay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const params: Record<string, string> = {};
    formData.forEach((value, key) => {
      params[key] = String(value);
    });

    if (!verifyAlipayNotify(params)) return new Response("failure", { status: 400 });
    validateAlipayNotifyIdentity(params);
    if (!isAlipayPaidStatus(params.trade_status)) return new Response("success");

    await completeAlipayRechargePayment({
      outTradeNo: params.out_trade_no,
      tradeNo: params.trade_no,
      tradeStatus: params.trade_status,
      totalAmount: params.total_amount,
      buyerLogonId: params.buyer_logon_id,
      rawCallback: params,
      source: "notify"
    });

    return new Response("success");
  } catch (error) {
    console.error("Alipay notify failed", error);
    return new Response("failure", { status: 400 });
  }
}
