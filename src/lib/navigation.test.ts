import { describe, expect, it } from "vitest";
import { safeInternalPath } from "./navigation";

describe("safeInternalPath", () => {
  it("keeps valid internal paths", () => {
    expect(safeInternalPath("/recharge?partner=ABCD")).toBe("/recharge?partner=ABCD");
  });

  it("rejects external and protocol-relative redirects", () => {
    expect(safeInternalPath("https://attacker.example")).toBe("/upload");
    expect(safeInternalPath("//attacker.example")).toBe("/upload");
    expect(safeInternalPath("/\\attacker.example")).toBe("/upload");
  });
});
