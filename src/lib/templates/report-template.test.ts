import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readStylingGender } from "../domain/styling-gender";
import { getTemplatePath, loadReportTemplate } from "./report-template";

describe("gender-specific makeup templates", () => {
  it.each([
    ["male", "妆容男.txt"],
    ["female", "妆容女.txt"]
  ] as const)("loads the %s makeup prompt", async (gender, fileName) => {
    const expectedPath = path.join(process.cwd(), "prompt", fileName);
    const template = await loadReportTemplate("color_makeup_outfit", gender);
    expect(getTemplatePath("color_makeup_outfit", gender)).toBe(expectedPath);
    expect(template.prompt_file).toBe(fileName);
    expect(template.prompt_text).toBe((await readFile(expectedPath, "utf8")).trim());
    expect(template.prompt_text.length).toBeGreaterThan(0);
  });

  it("defaults to the male makeup prompt", async () => {
    const template = await loadReportTemplate("color_makeup_outfit");
    expect(template.prompt_file).toBe("妆容男.txt");
  });
});

describe("gender-specific hairstyle templates", () => {
  it.each(["male", "female"] as const)("loads the %s prompt from its own directory", async (gender) => {
    const directory = gender === "female" ? "女" : "男";
    const template = await loadReportTemplate("hairstyle_recommendation", gender);
    const expectedPath = path.join(process.cwd(), "prompt", "发型", directory, "发型.txt");
    expect(getTemplatePath("hairstyle_recommendation", gender)).toBe(expectedPath);
    expect(template.prompt_text).toBe((await readFile(expectedPath, "utf8")).trim());
    expect(template.prompt_file).toBe(`发型/${directory}/发型.txt`);
  });

  it("defaults to the relocated male prompt", () => {
    expect(getTemplatePath("hairstyle_recommendation")).toBe(getTemplatePath("hairstyle_recommendation", "male"));
  });

  it("keeps other report prompts unchanged", () => {
    expect(getTemplatePath("glasses_analysis", "female")).toBe(getTemplatePath("glasses_analysis", "male"));
  });

  it("reads the saved task selection and defaults existing tasks to male", () => {
    expect(readStylingGender({ stylingGender: "female" })).toBe("female");
    expect(readStylingGender({ stylingGender: "male" })).toBe("male");
    expect(readStylingGender(null)).toBe("male");
    expect(readStylingGender({})).toBe("male");
  });
});
