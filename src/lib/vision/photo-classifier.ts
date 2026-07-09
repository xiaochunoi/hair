import Anthropic from "@anthropic-ai/sdk";
import type { Asset } from "@prisma/client";
import { readObject } from "@/lib/storage";

export type InferredPhotoRole = "headshot" | "half_body" | "full_body" | "reference";

export type ClassifiedSourceAsset = {
  assetId: string;
  originalIndex: number;
  inferredRole: InferredPhotoRole;
  confidence: number;
  reason: string;
};

const roleOrder: InferredPhotoRole[] = ["headshot", "half_body", "full_body"];

export async function classifySourceAssets(assets: Asset[]): Promise<ClassifiedSourceAsset[]> {
  const sorted = assets.slice().sort((a, b) => {
    const aIndex = getOriginalIndex(a);
    const bIndex = getOriginalIndex(b);
    return aIndex - bIndex;
  });

  if (process.env.PHOTO_CLASSIFICATION_PROVIDER === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    try {
      return await classifyWithAnthropic(sorted);
    } catch (error) {
      console.warn("[photo-classifier] anthropic classification failed; using fallback", error);
    }
  }

  return fallbackClassification(sorted);
}

export function selectPrimaryAssets(classified: ClassifiedSourceAsset[]) {
  const byRole = new Map(classified.map((item) => [item.inferredRole, item.assetId]));
  const first = classified[0]?.assetId;
  return {
    headshotAssetId: byRole.get("headshot") ?? first ?? null,
    halfBodyAssetId: byRole.get("half_body") ?? null,
    fullBodyAssetId: byRole.get("full_body") ?? null
  };
}

function fallbackClassification(assets: Asset[]): ClassifiedSourceAsset[] {
  return assets.map((asset, index) => ({
    assetId: asset.id,
    originalIndex: index,
    inferredRole: roleOrder[index] ?? "reference",
    confidence: assets.length === 1 ? 0.55 : 0.65,
    reason: assets.length === 1 ? "仅上传一张照片，作为主参考图使用" : "未启用视觉识别，按上传顺序保底识别"
  }));
}

async function classifyWithAnthropic(assets: Asset[]): Promise<ClassifiedSourceAsset[]> {
  const client = new Anthropic();
  const content: Anthropic.MessageParam["content"] = [
    {
      type: "text",
      text: [
        "请判断下面 1-3 张用户上传的人像照片分别更接近哪种类型：headshot（正脸/大头照）、half_body（半身照）、full_body（全身照）、reference（其他参考图）。",
        "只输出 JSON 数组，不要 Markdown，不要解释。数组每项必须包含：assetId、originalIndex、inferredRole、confidence、reason。",
        "confidence 是 0 到 1 的数字。若无法确定，请选择 reference 或按最接近的类型给较低 confidence。"
      ].join("\n")
    }
  ];

  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index];
    const bytes = await readObject(asset.objectKey, asset.storageProvider);
    content.push({ type: "text", text: `图片 ${index + 1}: assetId=${asset.id}, originalIndex=${index}` });
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: normalizeImageMime(asset.mimeType),
        data: bytes.toString("base64")
      }
    });
  }

  const response = await client.messages.create({
    model: process.env.PHOTO_CLASSIFICATION_MODEL ?? process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8",
    max_tokens: 2048,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium" },
    messages: [{ role: "user", content }]
  });

  if (response.stop_reason === "refusal") {
    throw new Error("照片类型识别请求被拒绝");
  }

  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
  const parsed = JSON.parse(stripJsonFence(text)) as ClassifiedSourceAsset[];
  return normalizeClassification(parsed, assets);
}

function normalizeClassification(items: ClassifiedSourceAsset[], assets: Asset[]) {
  const fallback = fallbackClassification(assets);
  const fallbackByAssetId = new Map(fallback.map((item) => [item.assetId, item]));
  return assets.map((asset, index) => {
    const item = items.find((candidate) => candidate.assetId === asset.id || candidate.originalIndex === index);
    const role = item?.inferredRole;
    if (item && (role === "headshot" || role === "half_body" || role === "full_body" || role === "reference")) {
      return {
        assetId: asset.id,
        originalIndex: index,
        inferredRole: role,
        confidence: clampConfidence(item.confidence),
        reason: item.reason || "视觉模型识别"
      };
    }
    return fallbackByAssetId.get(asset.id)!;
  });
}

function getOriginalIndex(asset: Asset) {
  const metadata = asset.metadataJson as { originalIndex?: number } | null;
  return typeof metadata?.originalIndex === "number" ? metadata.originalIndex : 0;
}

function normalizeImageMime(mimeType: string): "image/jpeg" | "image/png" | "image/webp" | "image/gif" {
  if (mimeType === "image/png" || mimeType === "image/webp" || mimeType === "image/gif") return mimeType;
  return "image/jpeg";
}

function clampConfidence(value: number) {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

function stripJsonFence(value: string) {
  return value.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
}
