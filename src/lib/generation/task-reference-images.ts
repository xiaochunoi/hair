import { readFile } from "node:fs/promises";
import path from "node:path";
import { hairstyleDirectoryByGender, type StylingGender } from "@/lib/domain/styling-gender";

export type TaskReferenceImage = {
  bytes: Buffer;
  fileName: string;
  mimeType: string;
};

type ReferenceImageConfig = {
  directory: string;
  fileNames: string[];
};

const referenceImagesByTaskType: Record<string, ReferenceImageConfig> = {
  hairstyle_recommendation: {
    directory: "发型",
    fileNames: ["1.jpg", "2.jpg", "3.jpg", "4.jpg"]
  },
  glasses_analysis: {
    directory: "眼镜",
    fileNames: ["眼镜1.png", "眼镜2.png", "眼镜3.png", "眼镜4.png", "眼镜5.png"]
  }
};

export async function loadTaskReferenceImages(taskType: string, stylingGender: StylingGender = "male"): Promise<TaskReferenceImage[]> {
  const config = referenceImagesByTaskType[taskType];
  if (!config) return [];
  const directory = taskType === "hairstyle_recommendation"
    ? path.join(config.directory, hairstyleDirectoryByGender[stylingGender])
    : config.directory;

  return Promise.all(
    config.fileNames.map(async (fileName) => ({
      bytes: await readFile(path.join(process.cwd(), "prompt", directory, fileName)),
      fileName,
      mimeType: mimeTypeFromFileName(fileName)
    }))
  );
}

function mimeTypeFromFileName(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();
  if (extension === ".png") return "image/png";
  if (extension === ".webp") return "image/webp";
  return "image/jpeg";
}
