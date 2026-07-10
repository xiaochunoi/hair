import { deflateSync } from "node:zlib";
import type { Asset, Order } from "@prisma/client";
import type { ReportTemplate } from "@/lib/templates/report-template";

type OrderWithOptionalAssets = Order & {
  headshotAsset?: Asset | null;
  halfBodyAsset?: Asset | null;
  fullBodyAsset?: Asset | null;
};

type PriorOutput = {
  imageNo: number;
  assetId: string;
  objectKey: string;
};

export type RenderedPrompt = {
  system: string;
  user: string;
};

type SourceAssetRole = "headshot" | "half_body" | "full_body";

type SourceAssetSelectionOrder = Pick<Order, "sourceAssetsJson" | "headshotAssetId" | "halfBodyAssetId" | "fullBodyAssetId">;

const taskSourceAssetRoleSlots: Record<string, SourceAssetRole[][]> = {
  face_base_analysis: [["headshot"], ["full_body", "half_body"]],
  hairstyle_recommendation: [["headshot"], ["half_body"]],
  glasses_analysis: [["headshot"]],
  color_makeup_outfit: [["headshot"], ["half_body"]],
  final_image_report: [["full_body", "half_body"], ["half_body"]]
};

const fallbackRoleByUploadIndex: SourceAssetRole[] = ["headshot", "half_body", "full_body"];

export function readSourceAssetIds(value: unknown) {
  return readClassifiedSourceAssets(value).map((item) => item.assetId);
}

export function selectSourceAssetIdsForTask(taskType: string, order: SourceAssetSelectionOrder) {
  const allAssetIds = readSourceAssetIds(order.sourceAssetsJson);
  if (allAssetIds.length <= 2) return allAssetIds;

  const selected: string[] = [];
  const slots = taskSourceAssetRoleSlots[taskType] ?? [["headshot"], ["half_body"], ["full_body"]];
  for (const roleCandidates of slots) {
    const assetId = roleCandidates.map((role) => findAssetIdByRole(role, order, allAssetIds)).find((id): id is string => Boolean(id));
    if (assetId && !selected.includes(assetId)) selected.push(assetId);
  }

  return selected.length > 0 ? selected : allAssetIds;
}

function readClassifiedSourceAssets(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      if (!item || typeof item !== "object" || !("assetId" in item) || typeof item.assetId !== "string") return null;
      const inferredRole = "inferredRole" in item && typeof item.inferredRole === "string" ? item.inferredRole : null;
      const role = inferredRole === "headshot" || inferredRole === "half_body" || inferredRole === "full_body" ? inferredRole : fallbackRoleByUploadIndex[index] ?? null;
      return { assetId: item.assetId, role };
    })
    .filter((item): item is { assetId: string; role: SourceAssetRole | null } => Boolean(item));
}

function findAssetIdByRole(role: SourceAssetRole, order: SourceAssetSelectionOrder, allAssetIds: string[]) {
  const primaryAssetId = getPrimaryAssetIdByRole(role, order);
  if (primaryAssetId && allAssetIds.includes(primaryAssetId)) return primaryAssetId;

  const classified = readClassifiedSourceAssets(order.sourceAssetsJson);
  return classified.find((item) => item.role === role)?.assetId ?? null;
}

function getPrimaryAssetIdByRole(role: SourceAssetRole, order: SourceAssetSelectionOrder) {
  if (role === "headshot") return order.headshotAssetId;
  if (role === "half_body") return order.halfBodyAssetId;
  return order.fullBodyAssetId;
}

export function buildRenderedPrompt(template: ReportTemplate, _order: OrderWithOptionalAssets, _sourceAssets: Asset[], _priorOutputs: PriorOutput[]): RenderedPrompt {
  return {
    system: "",
    user: template.prompt_text
  };
}

export function buildMockPng(template: ReportTemplate, order: Pick<Order, "orderNo">) {
  const width = template.output_config.width;
  const height = template.output_config.height;
  const scanlineLength = width * 4 + 1;
  const raw = Buffer.alloc(scanlineLength * height);
  const accent = pickAccent(template.image_no);

  for (let y = 0; y < height; y += 1) {
    const row = y * scanlineLength;
    raw[row] = 0;
    const t = y / Math.max(1, height - 1);
    const bg = mixRgb([255, 246, 236], [231, 199, 173], t);
    for (let x = 0; x < width; x += 1) {
      const px = row + 1 + x * 4;
      raw[px] = bg[0];
      raw[px + 1] = bg[1];
      raw[px + 2] = bg[2];
      raw[px + 3] = 255;
    }
  }

  fillRect(raw, width, 54, 54, width - 108, height - 108, [255, 250, 244, 220]);
  fillRect(raw, width, 84, 132, 460, 18, accent);
  fillRect(raw, width, 84, 210, 760, 74, [42, 37, 33, 255]);
  fillRect(raw, width, 84, 326, 912, 164, [42, 37, 33, 235]);

  const cards = 5;
  for (let index = 0; index < cards; index += 1) {
    const y = 590 + index * 150;
    fillRect(raw, width, 84, y, 912, 104, [255, 250, 244, 235]);
    fillRect(raw, width, 126, y + 36, 68 + index * 34, 18, accent);
    fillRect(raw, width, 126, y + 68, 560 - index * 34, 12, [117, 106, 96, 180]);
  }

  fillRect(raw, width, 84, height - 260, 912, 92, [185, 111, 74, 242]);
  drawCodeBars(raw, width, height, order.orderNo, 156, height - 226, [255, 250, 244, 235]);

  return encodePng(width, height, raw);
}

function getSourceRole(value: unknown, assetId: string) {
  if (!Array.isArray(value)) return null;
  const item = value.find((entry) => entry && typeof entry === "object" && "assetId" in entry && entry.assetId === assetId);
  if (item && typeof item === "object" && "inferredRole" in item && typeof item.inferredRole === "string") return item.inferredRole;
  return null;
}

function fallbackRoleByIndex(index: number) {
  if (index === 0) return "headshot";
  if (index === 1) return "half_body";
  if (index === 2) return "full_body";
  return "reference";
}

function pickAccent(imageNo: number): [number, number, number, number] {
  const colors: [number, number, number, number][] = [
    [185, 111, 74, 255],
    [140, 76, 50, 255],
    [39, 116, 95, 255],
    [176, 113, 29, 255],
    [104, 80, 146, 255]
  ];
  return colors[(imageNo - 1) % colors.length];
}

function mixRgb(from: number[], to: number[], t: number): [number, number, number] {
  return [
    Math.round(from[0] + (to[0] - from[0]) * t),
    Math.round(from[1] + (to[1] - from[1]) * t),
    Math.round(from[2] + (to[2] - from[2]) * t)
  ];
}

function fillRect(raw: Buffer, imageWidth: number, x: number, y: number, rectWidth: number, rectHeight: number, rgba: [number, number, number, number]) {
  const scanlineLength = imageWidth * 4 + 1;
  const maxY = Math.min(y + rectHeight, raw.length / scanlineLength);
  for (let py = Math.max(0, y); py < maxY; py += 1) {
    const row = py * scanlineLength;
    const maxX = Math.min(x + rectWidth, imageWidth);
    for (let px = Math.max(0, x); px < maxX; px += 1) {
      const offset = row + 1 + px * 4;
      blendPixel(raw, offset, rgba);
    }
  }
}

function drawCodeBars(raw: Buffer, imageWidth: number, imageHeight: number, value: string, x: number, y: number, rgba: [number, number, number, number]) {
  let cursor = x;
  for (const char of value.slice(-18)) {
    const code = char.charCodeAt(0);
    const height = 18 + (code % 7) * 7;
    fillRect(raw, imageWidth, cursor, Math.min(imageHeight - 1, y + 44 - height), 10, height, rgba);
    cursor += 18;
  }
}

function blendPixel(raw: Buffer, offset: number, rgba: [number, number, number, number]) {
  const alpha = rgba[3] / 255;
  raw[offset] = Math.round(rgba[0] * alpha + raw[offset] * (1 - alpha));
  raw[offset + 1] = Math.round(rgba[1] * alpha + raw[offset + 1] * (1 - alpha));
  raw[offset + 2] = Math.round(rgba[2] * alpha + raw[offset + 2] * (1 - alpha));
  raw[offset + 3] = 255;
}

function encodePng(width: number, height: number, raw: Buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0))]);
}

function pngChunk(type: string, data: Buffer) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buffer: Buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
