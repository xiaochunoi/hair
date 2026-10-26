import type { Asset } from "@prisma/client";
import type { ReportTemplate } from "@/lib/templates/report-template";
import type { TaskReferenceImage } from "@/lib/generation/task-reference-images";
import { readObject } from "@/lib/storage";

type RenderedPrompt = {
  system: string;
  user: string;
};

export type GeneratedImage = {
  bytes: Buffer;
  mimeType: string;
  extension: string;
  providerMetadata: unknown;
};

export class ImageProviderHttpError extends Error {
  constructor(public readonly status: number, details: string) {
    super(`image_provider_http_status=${status}: ${details}`);
    this.name = "ImageProviderHttpError";
  }
}

export async function generateReportImage(input: {
  prompt: RenderedPrompt;
  template: ReportTemplate;
  sourceAssets: Asset[];
  referenceImages: TaskReferenceImage[];
  signal?: AbortSignal;
}): Promise<GeneratedImage | null> {
  if (process.env.IMAGE_GENERATION_PROVIDER !== "openai-compatible") {
    return null;
  }
  if (!process.env.IMAGE_API_KEY) {
    throw new Error("缺少 IMAGE_API_KEY，无法调用 chatgpt-image-2 生成图片");
  }

  const endpoint = buildImageEndpoint();
  const form = new FormData();
  form.append("model", process.env.IMAGE_MODEL ?? "chatgpt-image-2");
  form.append("prompt", input.prompt.user);
  form.append("size", process.env.IMAGE_SIZE ?? `${input.template.output_config.width}x${input.template.output_config.height}`);
  form.append("n", "1");

  const outputFormat = process.env.IMAGE_OUTPUT_FORMAT ?? "png";
  form.append("response_format", process.env.IMAGE_RESPONSE_FORMAT ?? "b64_json");
  form.append("output_format", outputFormat);

  const imageField = process.env.IMAGE_API_IMAGE_FIELD ?? "image";
  if (input.sourceAssets.length === 0) {
    throw new Error("缺少参考照片，无法生成形象报告图");
  }

  for (const asset of input.sourceAssets) {
    const bytes = await readObject(asset.objectKey, asset.storageProvider);
    const file = new File([new Uint8Array(bytes)], asset.originalName ?? `${asset.id}.${extensionFromMime(asset.mimeType)}`, { type: asset.mimeType });
    form.append(imageField, file);
  }

  for (const referenceImage of input.referenceImages) {
    const file = new File([new Uint8Array(referenceImage.bytes)], referenceImage.fileName, { type: referenceImage.mimeType });
    form.append(imageField, file);
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.IMAGE_API_KEY}`
    },
    body: form,
    signal: input.signal
  });

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok) {
    const message = contentType.includes("application/json") ? JSON.stringify(await response.json()) : await response.text();
    throw new ImageProviderHttpError(response.status, message);
  }

  if (contentType.startsWith("image/")) {
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      bytes,
      mimeType: contentType.split(";")[0],
      extension: extensionFromMime(contentType),
      providerMetadata: { directImageResponse: true }
    };
  }

  const data = await response.json();
  const first = Array.isArray(data?.data) ? data.data[0] : data;
  if (!first) throw new Error("图片生成接口没有返回结果");

  if (typeof first.b64_json === "string") {
    return {
      bytes: Buffer.from(first.b64_json, "base64"),
      mimeType: mimeFromExtension(outputFormat),
      extension: outputFormat,
      providerMetadata: data
    };
  }

  if (typeof first.url === "string") {
    const imageResponse = await fetch(first.url, { signal: input.signal });
    if (!imageResponse.ok) throw new Error(`下载生成图片失败：${imageResponse.status}`);
    const mimeType = imageResponse.headers.get("content-type")?.split(";")[0] ?? mimeFromExtension(outputFormat);
    return {
      bytes: Buffer.from(await imageResponse.arrayBuffer()),
      mimeType,
      extension: extensionFromMime(mimeType),
      providerMetadata: data
    };
  }

  throw new Error("图片生成接口返回格式不包含 b64_json 或 url");
}

function buildImageEndpoint() {
  const baseUrl = process.env.IMAGE_API_BASE_URL;
  if (!baseUrl) throw new Error("缺少 IMAGE_API_BASE_URL，无法调用图片生成接口");
  const apiPath = process.env.IMAGE_API_PATH ?? "/v1/images/edits";
  return new URL(apiPath, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

function extensionFromMime(mimeType: string) {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  if (mimeType.includes("svg")) return "svg";
  return "jpg";
}

function mimeFromExtension(extension: string) {
  if (extension === "webp") return "image/webp";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  return "image/png";
}
