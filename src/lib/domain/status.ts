import { SINGLE_GENERATION_PACKAGE_AMOUNT_FEN } from "@/lib/billing/packages";

export const SOURCE_PHOTO_KINDS = ["source_headshot", "source_half_body", "source_full_body"] as const;
export type SourcePhotoKind = (typeof SOURCE_PHOTO_KINDS)[number];

export const REPORT_TASKS = [
  {
    imageNo: 1,
    taskType: "face_base_analysis",
    taskName: "五官和身材美学分析图",
    templateId: "face_body_prompt",
    templateVersion: "txt-1.0.0",
    dependencies: [] as number[]
  },
  {
    imageNo: 2,
    taskType: "hairstyle_recommendation",
    taskName: "发型设计推荐图",
    templateId: "hairstyle_prompt",
    templateVersion: "txt-1.0.0",
    dependencies: [] as number[]
  },
  {
    imageNo: 3,
    taskType: "glasses_analysis",
    taskName: "眼镜适配分析图",
    templateId: "glasses_prompt",
    templateVersion: "txt-1.0.0",
    dependencies: [] as number[]
  },
  {
    imageNo: 4,
    taskType: "color_makeup_outfit",
    taskName: "妆容设计推荐图",
    templateId: "makeup_prompt",
    templateVersion: "txt-1.0.0",
    dependencies: [] as number[]
  },
  {
    imageNo: 5,
    taskType: "final_image_report",
    taskName: "穿搭风格探索图",
    templateId: "outfit_prompt",
    templateVersion: "txt-1.0.0",
    dependencies: [] as number[]
  }
] as const;

export const PACKAGE_AMOUNT_FEN = SINGLE_GENERATION_PACKAGE_AMOUNT_FEN;
export const PACKAGE_ALREADY_COMPLETED = "PACKAGE_ALREADY_COMPLETED";
