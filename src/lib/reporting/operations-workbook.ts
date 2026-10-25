import ExcelJS from "exceljs";
import type { OperationsExportData } from "@/lib/reporting/operations-export-data";
import { reportingDateTime } from "@/lib/reporting/operations-export-data";

const COLORS = {
  ink: "332820",
  muted: "77695F",
  accent: "914B32",
  accentLight: "F4E7DF",
  header: "6F3B2A",
  line: "DDCFC5",
  white: "FFFFFF",
  green: "28745F"
};

const CURRENCY_FORMAT = '¥#,##0.00;[Red]-¥#,##0.00';
const PERCENT_FORMAT = "0.00%";
const INTEGER_FORMAT = "#,##0";

export async function buildOperationsWorkbook(data: OperationsExportData) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "平台运营后台";
  workbook.lastModifiedBy = data.report.exportedBy;
  workbook.created = data.report.exportedAt;
  workbook.modified = data.report.exportedAt;
  workbook.calcProperties.fullCalcOnLoad = true;

  addReportInfoSheet(workbook, data);
  if (data.operations) {
    addSnapshotSheet(workbook, data.operations.snapshot);
    addSummarySheet(workbook, data.operations.summaries);
    addDailySheet(workbook, data.operations.daily);
    addHourlySheet(workbook, data.operations.hourly, data.report.range.days);
  }
  if (data.partners) {
    addPartnerSummarySheet(workbook, data.partners.summary);
    addPartnerDailySheet(workbook, data.partners.daily);
  }
  if (data.finance) {
    addCommissionSheet(workbook, data.finance.commissions);
    addSettlementSheet(workbook, data.finance.settlements);
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function addReportInfoSheet(workbook: ExcelJS.Workbook, data: OperationsExportData) {
  const sheet = workbook.addWorksheet("报表说明", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.properties.tabColor = { argb: COLORS.accent };
  sheet.columns = [{ width: 25 }, { width: 72 }];
  addTitle(sheet, "平台运营数据报表", 2);
  const rows = [
    ["统计开始日期", data.report.range.startLabel],
    ["统计结束日期", data.report.range.endLabel],
    ["统计天数", data.report.range.days],
    ["导出时间", reportingDateTime(data.report.exportedAt)],
    ["导出管理员", data.report.exportedBy],
    ["统计时区", `${data.report.timeZone}（北京时间）`],
    ["包含内容", [data.sections.operations ? "运营数据" : "", data.sections.partners ? "主播数据" : "", data.sections.finance ? "财务明细" : ""].filter(Boolean).join("、")],
    ["活跃用户口径", "UsageActivity 中按注册用户或访客设备去重；同一未登录设备按 visitorId 计为一人。"],
    ["生成用户口径", "统计周期内提交完整生成订单的去重注册用户。"],
    ["生成批次口径", "统计周期内已提交并扣除积分的完整生成订单数量。"],
    ["成功图片口径", "统计周期内写入 GenerationOutput 的成功图片数量。"],
    ["充值金额口径", "状态为已支付的充值订单金额，内部按分汇总，Excel 中按人民币元展示。"],
    ["推广成交额口径", "已经产生主播佣金且未冲销的充值订单金额。"],
    ["当前在线口径", "导出时最近 2 分钟仍有网站心跳的去重设备数量。"],
    ["当前快照说明", "当前在线、正在生成等指标只代表导出时刻，不代表整个统计周期。"],
    ["历史限制", "历史在线峰值和历史任务队列峰值未记录，因此不在本报表中提供。"]
  ];
  for (const row of rows) sheet.addRow(row);
  styleKeyValueSheet(sheet, 2, rows.length + 1);
}

function addSnapshotSheet(workbook: ExcelJS.Workbook, snapshot: NonNullable<OperationsExportData["operations"]>["snapshot"]) {
  const sheet = workbook.addWorksheet("当前运营快照");
  sheet.columns = [{ width: 26 }, { width: 20 }, { width: 52 }];
  addTitle(sheet, "当前运营快照", 3);
  addHeader(sheet, ["指标", "数值", "说明"]);
  const rows: Array<[string, string | number, string]> = [
    ["当前在线用户", snapshot.onlineVisitors, "最近 2 分钟有网站心跳的设备"],
    ["正在生成批次", snapshot.activeGenerating, "待处理或处理中的生成任务"],
    ["近 1 分钟用户", snapshot.oneMinuteUsers, "按访客设备去重"],
    ["近 30 分钟用户", snapshot.thirtyMinutesUsers, "按访客设备去重"],
    ["近 1 小时用户", snapshot.oneHourUsers, "按访客设备去重"],
    ["近 24 小时用户", snapshot.twentyFourHourUsers, "按访客设备去重"],
    ["近 24 小时生成用户", snapshot.generationUsers24h, "提交过完整生成订单的去重注册用户"],
    ["快照生成时间", reportingDateTime(snapshot.generatedAt), "北京时间"]
  ];
  rows.forEach((row) => sheet.addRow(row));
  finishTable(sheet, 2, rows.length + 2, 3);
}

function addSummarySheet(workbook: ExcelJS.Workbook, rows: NonNullable<OperationsExportData["operations"]>["summaries"]) {
  const sheet = workbook.addWorksheet("运营汇总");
  const headers = ["统计周期", "活跃用户", "新注册", "生成用户", "生成批次", "成功图片", "失败任务", "充值订单", "充值用户", "充值金额", "主播成交额", "生成转化率", "充值转化率", "生成成功率", "客单价", "人均生成批次"];
  addHeader(sheet, headers);
  rows.forEach((item, index) => {
    const excelRow = index + 2;
    sheet.addRow([
      safeText(item.label), item.activeUsers, item.newUsers, item.generationUsers, item.generationBatches, item.generatedImages, item.failedTasks,
      item.rechargeOrders, item.rechargeUsers, item.rechargeFen / 100, item.partnerGmvFen / 100,
      { formula: `IFERROR(D${excelRow}/B${excelRow},0)` },
      { formula: `IFERROR(I${excelRow}/B${excelRow},0)` },
      { formula: `IFERROR(F${excelRow}/(F${excelRow}+G${excelRow}),0)` },
      { formula: `IFERROR(J${excelRow}/H${excelRow},0)` },
      { formula: `IFERROR(E${excelRow}/D${excelRow},0)` }
    ]);
  });
  setWidths(sheet, [28, 12, 12, 12, 12, 12, 12, 12, 12, 15, 15, 14, 14, 14, 14, 16]);
  applyNumberFormat(sheet, 2, rows.length + 1, [2, 3, 4, 5, 6, 7, 8, 9], INTEGER_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [10, 11, 15], CURRENCY_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [12, 13, 14], PERCENT_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [16], "0.00");
  finishTable(sheet, 1, rows.length + 1, headers.length);
}

function addDailySheet(workbook: ExcelJS.Workbook, rows: NonNullable<OperationsExportData["operations"]>["daily"]) {
  const sheet = workbook.addWorksheet("每日趋势");
  const headers = ["日期", "活跃用户", "新注册", "生成用户", "生成批次", "成功图片", "失败任务", "充值订单", "充值用户", "充值金额", "推广访问", "推广注册", "主播成交订单", "主播成交额", "生成转化率", "充值转化率", "生成成功率"];
  addHeader(sheet, headers);
  rows.forEach((item, index) => {
    const excelRow = index + 2;
    sheet.addRow([
      item.date, item.activeUsers, item.newUsers, item.generationUsers, item.generationBatches, item.generatedImages, item.failedTasks,
      item.rechargeOrders, item.rechargeUsers, item.rechargeFen / 100, item.partnerClicks, item.partnerRegistrations, item.partnerOrders, item.partnerGmvFen / 100,
      { formula: `IFERROR(D${excelRow}/B${excelRow},0)` }, { formula: `IFERROR(I${excelRow}/B${excelRow},0)` }, { formula: `IFERROR(F${excelRow}/(F${excelRow}+G${excelRow}),0)` }
    ]);
  });
  setWidths(sheet, [14, 12, 12, 12, 12, 12, 12, 12, 12, 15, 12, 12, 15, 15, 14, 14, 14]);
  applyNumberFormat(sheet, 2, rows.length + 1, [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13], INTEGER_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [10, 14], CURRENCY_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [15, 16, 17], PERCENT_FORMAT);
  finishTable(sheet, 1, rows.length + 1, headers.length);
}

function addHourlySheet(workbook: ExcelJS.Workbook, rows: NonNullable<OperationsExportData["operations"]>["hourly"], days: number) {
  const sheet = workbook.addWorksheet("小时分布");
  const headers = ["时段", "活跃用户", "生成用户", "生成批次", "成功图片", "失败任务", "日均活跃用户", "日均生成批次"];
  addHeader(sheet, headers);
  rows.forEach((item, index) => {
    const excelRow = index + 2;
    sheet.addRow([safeText(item.label), item.activeUsers, item.generationUsers, item.generationBatches, item.generatedImages, item.failedTasks, { formula: `IFERROR(B${excelRow}/${days},0)` }, { formula: `IFERROR(D${excelRow}/${days},0)` }]);
  });
  setWidths(sheet, [18, 14, 14, 14, 14, 14, 16, 16]);
  applyNumberFormat(sheet, 2, rows.length + 1, [2, 3, 4, 5, 6], INTEGER_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [7, 8], "0.00");
  finishTable(sheet, 1, rows.length + 1, headers.length);
}

function addPartnerSummarySheet(workbook: ExcelJS.Workbook, rows: NonNullable<OperationsExportData["partners"]>["summary"]) {
  const sheet = workbook.addWorksheet("主播汇总");
  const headers = ["主播ID", "主播名称", "平台", "绑定账号", "联系方式", "合作状态", "合作开始", "合作结束", "分佣方式", "固定佣金", "比例佣金", "链接数", "推广访问", "归因注册", "成交用户", "成交订单", "成交额", "待结算佣金", "已结算佣金", "已冲销佣金", "访问注册率", "注册付费率", "访问付费率", "平均客单价", "实际佣金率"];
  addHeader(sheet, headers);
  rows.forEach((item, index) => {
    const excelRow = index + 2;
    sheet.addRow([
      safeText(item.id), safeText(item.name), safeText(item.platform || ""), safeText(item.userEmail || ""), safeText(item.contactInfo || ""), item.status,
      reportingDateTime(item.startsAt), reportingDateTime(item.endsAt), item.commissionMode === "fixed" ? "固定金额" : "订单比例", item.fixedCommissionFen / 100, item.commissionRateBasisPts / 10000,
      item.links, item.clicks, item.registrations, item.customers, item.orders, item.gmvFen / 100, item.pendingCommissionFen / 100, item.settledCommissionFen / 100, item.reversedCommissionFen / 100,
      { formula: `IFERROR(N${excelRow}/M${excelRow},0)` }, { formula: `IFERROR(O${excelRow}/N${excelRow},0)` }, { formula: `IFERROR(O${excelRow}/M${excelRow},0)` },
      { formula: `IFERROR(Q${excelRow}/P${excelRow},0)` }, { formula: `IFERROR((R${excelRow}+S${excelRow})/Q${excelRow},0)` }
    ]);
  });
  setWidths(sheet, [25, 18, 14, 28, 24, 12, 21, 21, 14, 14, 14, 10, 12, 12, 12, 12, 15, 15, 15, 15, 14, 14, 14, 15, 14]);
  applyNumberFormat(sheet, 2, rows.length + 1, [10, 17, 18, 19, 20, 24], CURRENCY_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [11, 21, 22, 23, 25], PERCENT_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [12, 13, 14, 15, 16], INTEGER_FORMAT);
  finishTable(sheet, 1, rows.length + 1, headers.length);
}

function addPartnerDailySheet(workbook: ExcelJS.Workbook, rows: NonNullable<OperationsExportData["partners"]>["daily"]) {
  const sheet = workbook.addWorksheet("主播每日数据");
  const headers = ["日期", "主播ID", "主播名称", "平台", "推广访问", "归因注册", "成交用户", "成交订单", "成交额", "新增佣金", "冲销佣金", "访问注册率", "注册付费率", "访问付费率", "平均客单价"];
  addHeader(sheet, headers);
  rows.forEach((item, index) => {
    const excelRow = index + 2;
    sheet.addRow([
      item.date, safeText(item.partnerId), safeText(item.partnerName), safeText(item.platform || ""), item.clicks, item.registrations, item.customers, item.orders,
      item.gmvFen / 100, item.commissionFen / 100, item.reversedCommissionFen / 100,
      { formula: `IFERROR(F${excelRow}/E${excelRow},0)` }, { formula: `IFERROR(G${excelRow}/F${excelRow},0)` }, { formula: `IFERROR(G${excelRow}/E${excelRow},0)` }, { formula: `IFERROR(I${excelRow}/H${excelRow},0)` }
    ]);
  });
  setWidths(sheet, [14, 25, 18, 14, 12, 12, 12, 12, 15, 15, 15, 14, 14, 14, 15]);
  applyNumberFormat(sheet, 2, rows.length + 1, [5, 6, 7, 8], INTEGER_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [9, 10, 11, 15], CURRENCY_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [12, 13, 14], PERCENT_FORMAT);
  finishTable(sheet, 1, rows.length + 1, headers.length);
}

function addCommissionSheet(workbook: ExcelJS.Workbook, rows: NonNullable<OperationsExportData["finance"]>["commissions"]) {
  const sheet = workbook.addWorksheet("主播佣金明细");
  const headers = ["佣金ID", "主播", "平台", "客户邮箱", "充值订单号", "套餐", "充值金额", "成交时分佣方式", "固定佣金快照", "比例佣金快照", "实际佣金", "佣金状态", "推广链接", "可结算时间", "所属提现单", "产生时间", "冲销时间", "冲销原因"];
  addHeader(sheet, headers);
  rows.forEach((item) => sheet.addRow([
    safeText(item.id), safeText(item.partner.name), safeText(item.partner.platform || ""), safeText(item.customerUser.email || ""), safeText(item.rechargeOrderId), safeText(item.rechargeOrder.packageName),
    item.orderAmountFen / 100, item.commissionMode === "fixed" ? "固定金额" : "订单比例", item.fixedCommissionFenSnapshot === null ? "" : item.fixedCommissionFenSnapshot / 100,
    item.commissionRateBasisPtsSnapshot === null ? "" : item.commissionRateBasisPtsSnapshot / 10000, item.commissionAmountFen / 100, commissionStatus(item.status),
    item.partnerLink ? `${safeText(item.partnerLink.name)}（${safeText(item.partnerLink.code)}）` : "", reportingDateTime(item.eligibleAt), safeText(item.settlementId || ""),
    reportingDateTime(item.createdAt), reportingDateTime(item.reversedAt), safeText(item.reversalReason || "")
  ]));
  setWidths(sheet, [25, 18, 14, 28, 25, 20, 15, 16, 16, 16, 15, 13, 25, 21, 25, 21, 21, 32]);
  applyNumberFormat(sheet, 2, rows.length + 1, [7, 9, 11], CURRENCY_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [10], PERCENT_FORMAT);
  finishTable(sheet, 1, rows.length + 1, headers.length);
}

function addSettlementSheet(workbook: ExcelJS.Workbook, rows: NonNullable<OperationsExportData["finance"]>["settlements"]) {
  const sheet = workbook.addWorksheet("提现与打款明细");
  const headers = ["提现单号", "主播", "平台", "佣金笔数", "申请金额", "核算金额", "实际打款金额", "结算开始", "结算结束", "状态", "打款方式", "打款流水号", "申请时间", "审核时间", "打款时间", "驳回原因", "打款备注", "强制低额结清"];
  addHeader(sheet, headers);
  rows.forEach((item) => sheet.addRow([
    safeText(item.id), safeText(item.partner.name), safeText(item.partner.platform || ""), item._count.commissions, item.requestedAmountFen / 100, item.amountFen / 100,
    item.actualAmountFen === null ? "" : item.actualAmountFen / 100, reportingDateTime(item.periodStart), reportingDateTime(item.periodEnd), settlementStatus(item.status),
    item.paymentMethod === "alipay" ? "支付宝" : item.paymentMethod === "wechat" ? "微信" : "", safeText(item.paymentReference || ""), reportingDateTime(item.submittedAt), reportingDateTime(item.reviewedAt), reportingDateTime(item.paidAt),
    safeText(item.rejectionReason || ""), safeText(item.paymentNote || item.note || ""), item.forceBelowMinimum ? "是" : "否"
  ]));
  setWidths(sheet, [25, 18, 14, 12, 15, 15, 15, 21, 21, 14, 12, 25, 21, 21, 21, 30, 30, 14]);
  applyNumberFormat(sheet, 2, rows.length + 1, [4], INTEGER_FORMAT);
  applyNumberFormat(sheet, 2, rows.length + 1, [5, 6, 7], CURRENCY_FORMAT);
  finishTable(sheet, 1, rows.length + 1, headers.length);
}

function addTitle(sheet: ExcelJS.Worksheet, title: string, columns: number) {
  sheet.mergeCells(1, 1, 1, columns);
  const cell = sheet.getCell(1, 1);
  cell.value = title;
  cell.font = { name: "Microsoft YaHei", size: 18, bold: true, color: { argb: COLORS.white } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.header } };
  cell.alignment = { vertical: "middle", horizontal: "left" };
  sheet.getRow(1).height = 34;
}

function addHeader(sheet: ExcelJS.Worksheet, headers: string[]) {
  const row = sheet.addRow(headers);
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: "Microsoft YaHei", size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.header } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border();
  });
}

function finishTable(sheet: ExcelJS.Worksheet, headerRow: number, lastRow: number, lastColumn: number) {
  sheet.views = [{ state: "frozen", ySplit: headerRow, xSplit: 1 }];
  sheet.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: lastColumn } };
  sheet.pageSetup = { orientation: lastColumn > 8 ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  sheet.headerFooter.oddFooter = "第 &P / &N 页";
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === headerRow) return;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: "Microsoft YaHei", size: 10, color: { argb: COLORS.ink } };
      cell.alignment = { vertical: "top", wrapText: true };
      cell.border = border();
    });
  });
}

function styleKeyValueSheet(sheet: ExcelJS.Worksheet, firstRow: number, lastRow: number) {
  for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    row.height = 27;
    row.getCell(1).font = { name: "Microsoft YaHei", bold: true, color: { argb: COLORS.accent } };
    row.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.accentLight } };
    row.eachCell((cell) => { cell.border = border(); cell.alignment = { vertical: "middle", wrapText: true }; });
  }
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.pageSetup = { orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
}

function setWidths(sheet: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
}

function applyNumberFormat(sheet: ExcelJS.Worksheet, firstRow: number, lastRow: number, columns: number[], numFmt: string) {
  for (let row = firstRow; row <= lastRow; row += 1) for (const column of columns) sheet.getCell(row, column).numFmt = numFmt;
}

function border(): Partial<ExcelJS.Borders> {
  return { bottom: { style: "thin", color: { argb: COLORS.line } } };
}

function safeText(value: string) {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

function commissionStatus(status: string) {
  return status === "pending" ? "待结算" : status === "settled" ? "已结算" : "已冲销";
}

function settlementStatus(status: string) {
  return status === "reviewing" ? "审核中" : status === "awaiting_payment" ? "待打款" : status === "paid" ? "已打款" : status === "rejected" ? "已驳回" : "已作废";
}
