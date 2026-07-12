import { readFile } from "node:fs/promises";
import path from "node:path";

const defaultOutputConfig = {
  width: 1080,
  height: 1920,
  format: "png",
  style: "vertical_chinese_image_report"
};

const promptTemplateByTaskType: Record<
  string,
  {
    templateId: string;
    templateName: string;
    imageNo: number;
    fileName: string;
  }
> = {
  face_base_analysis: {
    templateId: "face_body_prompt",
    templateName: "五官和身材美学分析图",
    imageNo: 1,
    fileName: "五官和身材.txt"
  },
  hairstyle_recommendation: {
    templateId: "hairstyle_prompt",
    templateName: "发型/妆容推荐图",
    imageNo: 2,
    fileName: "发型.txt"
  },
  glasses_analysis: {
    templateId: "glasses_prompt",
    templateName: "眼镜适配分析图",
    imageNo: 3,
    fileName: "眼镜.txt"
  },
  color_makeup_outfit: {
    templateId: "makeup_prompt",
    templateName: "整体形象分析图",
    imageNo: 4,
    fileName: "妆容.txt"
  },
  final_image_report: {
    templateId: "outfit_prompt",
    templateName: "穿搭风格探索图",
    imageNo: 5,
    fileName: "穿搭.txt"
  }
};

export type ReportTemplate = {
  template_id: string;
  template_name: string;
  template_version: string;
  task_type: string;
  image_no: number;
  prompt_file: string;
  prompt_text: string;
  output_config: typeof defaultOutputConfig;
};

export function getTemplatePath(taskType: string) {
  const template = promptTemplateByTaskType[taskType];
  if (!template) {
    throw new Error(`Unknown report task type: ${taskType}`);
  }
  return path.join(process.cwd(), "prompt", template.fileName);
}

export async function loadReportTemplate(taskType: string): Promise<ReportTemplate> {
  const template = promptTemplateByTaskType[taskType];
  if (!template) {
    throw new Error(`Unknown report task type: ${taskType}`);
  }

  const promptPath = getTemplatePath(taskType);
  const promptText = (await readFile(promptPath, "utf8")).trim();
  if (!promptText) {
    throw new Error(`Prompt file is empty: ${template.fileName}`);
  }

  return {
    template_id: template.templateId,
    template_name: template.templateName,
    template_version: "txt-1.0.0",
    task_type: taskType,
    image_no: template.imageNo,
    prompt_file: template.fileName,
    prompt_text: promptText,
    output_config: { ...defaultOutputConfig }
  };
}
