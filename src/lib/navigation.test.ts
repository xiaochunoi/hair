import { describe, expect, it } from "vitest";
import { postAuthPath, safeInternalPath } from "./navigation";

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

describe("postAuthPath", () => {
  it("returns regular users to the generation page instead of admin pages", () => {
    expect(postAuthPath("/admin", false)).toBe("/upload");
    expect(postAuthPath("/admin/partners", false)).toBe("/upload");
  });

  it("preserves admin pages for super administrators", () => {
    expect(postAuthPath("/admin", true)).toBe("/admin");
    expect(postAuthPath("/admin/partners", true)).toBe("/admin/partners");
  });

  it("preserves non-admin destinations", () => {
    expect(postAuthPath("/recharge", false)).toBe("/recharge");
  });
});
