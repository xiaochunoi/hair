import { listPublicRechargePackages } from "@/lib/services/recharge-service";

export async function GET() {
  return Response.json({ packages: listPublicRechargePackages() });
}
