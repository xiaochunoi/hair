import { AlipaySdk, type AlipaySdkSignType } from "alipay-sdk";
import QRCode from "qrcode";

export type AlipayPrecreatePayment = {
  provider: "alipay_f2f";
  label: string;
  outTradeNo: string;
  qrCodeUrl: string;
  qrCodeDataUrl: string;
  mobilePayUrl: string;
  expiresAt: string;
};

export type AlipayTradeQueryResult = {
  outTradeNo?: string;
  tradeNo?: string;
  tradeStatus?: string;
  totalAmount?: string;
  buyerLogonId?: string;
  raw: Record<string, unknown>;
};

type PrecreateInput = {
  orderId: string;
  packageName: string;
  amountFen: number;
  expiresAt: Date;
};

const ALIPAY_PROVIDER = "alipay_f2f" as const;

export function getAlipayProvider() {
  return ALIPAY_PROVIDER;
}

export function buildOutTradeNo(orderId: string) {
  return `RCH_${orderId}`;
}

export function parseRechargeOrderIdFromOutTradeNo(outTradeNo: string) {
  if (!outTradeNo.startsWith("RCH_")) throw new Error("支付宝订单号无效");
  const orderId = outTradeNo.slice(4);
  if (!orderId) throw new Error("支付宝订单号无效");
  return orderId;
}

export function fenToAlipayAmount(amountFen: number) {
  return (amountFen / 100).toFixed(2);
}

export function alipayAmountToFen(totalAmount: string | number) {
  return Math.round(Number(totalAmount) * 100);
}

export function isAlipayPaidStatus(status?: string | null) {
  return status === "TRADE_SUCCESS" || status === "TRADE_FINISHED";
}

export async function createAlipayPrecreatePayment(input: PrecreateInput): Promise<AlipayPrecreatePayment> {
  const client = getAlipayClient();
  const outTradeNo = buildOutTradeNo(input.orderId);
  const totalAmount = fenToAlipayAmount(input.amountFen);
  const notifyUrl = getAlipayNotifyUrl();
  const response = await client.exec("alipay.trade.precreate", {
    notify_url: notifyUrl,
    bizContent: {
      outTradeNo,
      totalAmount,
      subject: input.packageName,
      body: `充值套餐：${input.packageName}`,
      timeoutExpress: process.env.ALIPAY_TIMEOUT_EXPRESS?.trim() || "30m"
    }
  });

  const qrCodeUrl = String(response.qrCode ?? response.qr_code ?? "");
  if (!qrCodeUrl) throw new Error(response.subMsg ?? response.sub_msg ?? response.msg ?? "支付宝预下单失败，未返回二维码");
  const qrCodeDataUrl = await QRCode.toDataURL(qrCodeUrl, { margin: 1, width: 240 });

  return {
    provider: ALIPAY_PROVIDER,
    label: "支付宝当面付",
    outTradeNo,
    qrCodeUrl,
    qrCodeDataUrl,
    mobilePayUrl: buildMobileAlipayUrl(qrCodeUrl),
    expiresAt: input.expiresAt.toISOString()
  };
}

export async function queryAlipayTrade(outTradeNo: string): Promise<AlipayTradeQueryResult> {
  const response = await getAlipayClient().exec("alipay.trade.query", {
    bizContent: { outTradeNo }
  });

  return {
    outTradeNo: response.outTradeNo ?? response.out_trade_no,
    tradeNo: response.tradeNo ?? response.trade_no,
    tradeStatus: response.tradeStatus ?? response.trade_status,
    totalAmount: response.totalAmount ?? response.total_amount,
    buyerLogonId: response.buyerLogonId ?? response.buyer_logon_id,
    raw: response
  };
}

export function verifyAlipayNotify(params: Record<string, string>) {
  return getAlipayClient().checkNotifySign(params);
}

export function validateAlipayNotifyIdentity(params: Record<string, string>) {
  const appId = requiredEnv("ALIPAY_APP_ID");
  if (params.app_id && params.app_id !== appId) throw new Error("支付宝 app_id 不匹配");
  const sellerId = process.env.ALIPAY_SELLER_ID?.trim();
  if (sellerId && params.seller_id && params.seller_id !== sellerId) throw new Error("支付宝 seller_id 不匹配");
}

export function getAlipayNotifyUrl() {
  const configuredNotifyUrl = process.env.ALIPAY_NOTIFY_URL?.trim();
  if (configuredNotifyUrl) return configuredNotifyUrl;

  const baseUrl = requiredEnv("APP_BASE_URL").replace(/\/$/, "");
  return `${baseUrl}/api/payments/alipay/notify`;
}

export function buildMobileAlipayUrl(qrCodeUrl: string) {
  return `alipays://platformapi/startapp?saId=10000007&qrcode=${encodeURIComponent(qrCodeUrl)}`;
}

function getAlipayClient() {
  const appId = requiredEnv("ALIPAY_APP_ID");
  const privateKey = normalizePem(requiredEnv("ALIPAY_PRIVATE_KEY"), "PRIVATE KEY");
  const alipayPublicKey = normalizePem(requiredEnv("ALIPAY_PUBLIC_KEY"), "PUBLIC KEY");
  const gateway = process.env.ALIPAY_GATEWAY_URL?.trim() || process.env.ALIPAY_GATEWAY?.trim() || "https://openapi.alipay.com/gateway.do";
  const signType = (process.env.ALIPAY_SIGN_TYPE?.trim() || "RSA2") as AlipaySdkSignType;
  const keyType = getPrivateKeyType(privateKey);

  return new AlipaySdk({
    appId,
    privateKey,
    alipayPublicKey,
    gateway,
    signType,
    keyType,
    camelcase: true
  });
}

function normalizePem(value: string, type: "PRIVATE KEY" | "PUBLIC KEY") {
  const normalized = value.replace(/\\n/g, "\n").trim();
  if (normalized.includes("-----BEGIN")) return normalized;

  const compact = normalized.replace(/\s+/g, "");
  const lines = compact.match(/.{1,64}/g)?.join("\n") ?? compact;
  return `-----BEGIN ${type}-----\n${lines}\n-----END ${type}-----`;
}

function getPrivateKeyType(privateKey: string) {
  return privateKey.includes("-----BEGIN PRIVATE KEY-----") ? "PKCS8" : "PKCS1";
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} 未配置`);
  return value;
}
