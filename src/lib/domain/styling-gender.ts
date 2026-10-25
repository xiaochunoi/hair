export type StylingGender = "male" | "female";

export const hairstyleDirectoryByGender: Record<StylingGender, string> = {
  male: "男",
  female: "女"
};

export function readStylingGender(input: unknown): StylingGender {
  return input && typeof input === "object" && "stylingGender" in input && input.stylingGender === "female" ? "female" : "male";
}
