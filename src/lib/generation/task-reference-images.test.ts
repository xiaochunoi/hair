import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadTaskReferenceImages } from "./task-reference-images";

describe("task reference images", () => {
  it("loads hairstyle references in prompt image order", async () => {
    const references = await loadTaskReferenceImages("hairstyle_recommendation");

    expect(references.map((reference) => reference.fileName)).toEqual(["1.jpg", "2.jpg", "3.jpg", "4.jpg"]);
    expect(references.every((reference) => reference.mimeType === "image/jpeg")).toBe(true);
    expect(references.every((reference) => reference.bytes.length > 0)).toBe(true);
  });

  it.each(["male", "female"] as const)("reads the four %s references from the selected directory", async (gender) => {
    const directory = gender === "female" ? "女" : "男";
    const references = await loadTaskReferenceImages("hairstyle_recommendation", gender);
    for (const [index, reference] of references.entries()) {
      const bytes = await readFile(path.join(process.cwd(), "prompt", "发型", directory, `${index + 1}.jpg`));
      expect(reference.bytes).toEqual(bytes);
    }
    expect(references).toHaveLength(4);
  });

  it("loads glasses references in prompt image order", async () => {
    const references = await loadTaskReferenceImages("glasses_analysis");

    expect(references.map((reference) => reference.fileName)).toEqual(["眼镜1.png", "眼镜2.png", "眼镜3.png", "眼镜4.png", "眼镜5.png"]);
    expect(references.every((reference) => reference.mimeType === "image/png")).toBe(true);
    expect(references.every((reference) => reference.bytes.length > 0)).toBe(true);
  });

  it("does not attach fixed references to unrelated tasks", async () => {
    await expect(loadTaskReferenceImages("face_base_analysis")).resolves.toEqual([]);
  });
});
