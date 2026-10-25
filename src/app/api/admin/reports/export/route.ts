import { NextRequest } from "next/server";
import { isAuthRequiredError, isForbiddenError, requireSuperAdminUser } from "@/lib/auth/current-user";
import { jsonError } from "@/lib/http";
import { collectOperationsExportData, ExportSections } from "@/lib/reporting/operations-export-data";
import { buildOperationsWorkbook } from "@/lib/reporting/operations-workbook";
import { ExportRangeError, parseExportRange } from "@/lib/reporting/export-range";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const admin = await requireSuperAdminUser();
    const { searchParams } = new URL(request.url);
    const range = parseExportRange(searchParams.get("start"), searchParams.get("end"));
    const sections: ExportSections = {
      operations: searchParams.get("operations") !== "false",
      partners: searchParams.get("partners") !== "false",
      finance: searchParams.get("finance") !== "false"
    };
    if (!sections.operations && !sections.partners && !sections.finance) return jsonError("请至少选择一类导出内容。", 400, "EXPORT_SECTION_REQUIRED");

    const data = await collectOperationsExportData(range, sections, { id: admin.id, email: admin.email });
    const buffer = await buildOperationsWorkbook(data);
    const timestamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15).replace("T", "-");
    const filename = `平台运营报表_${range.startLabel}至${range.endLabel}_${timestamp}.xlsx`;

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": contentDisposition(filename),
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    if (isAuthRequiredError(error)) return jsonError(error.message, 401, "AUTH_REQUIRED");
    if (isForbiddenError(error)) return jsonError(error.message, 403, "FORBIDDEN");
    if (error instanceof ExportRangeError) return jsonError(error.message, 400, "EXPORT_RANGE_INVALID");
    return jsonError(error instanceof Error ? error.message : "生成运营报表失败", 500, "ADMIN_REPORT_EXPORT_FAILED");
  }
}

function contentDisposition(filename: string) {
  return `attachment; filename="operations-report.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
