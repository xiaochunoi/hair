import { describe, expect, it } from "vitest";
import {
  CREDITS_PER_GENERATION,
  REFERRAL_REGISTRATIONS_PER_REWARD,
  SINGLE_GENERATION_PACKAGE_AMOUNT_FEN,
  SINGLE_GENERATION_PACKAGE_GENERATION_COUNT,
  SINGLE_GENERATION_PACKAGE_IMAGE_COUNT,
  getRechargePackage
} from "./packages";

describe("recharge packages", () => {
  it("rewards every ten successful referral registrations", () => {
    expect(REFERRAL_REGISTRATIONS_PER_REWARD).toBe(10);
  });

  it("grants three complete generations for the 19.9 yuan package", () => {
    const pkg = getRechargePackage("single_generation");

    expect(pkg).toMatchObject({
      amountFen: SINGLE_GENERATION_PACKAGE_AMOUNT_FEN,
      generationCount: SINGLE_GENERATION_PACKAGE_GENERATION_COUNT,
      imageCount: SINGLE_GENERATION_PACKAGE_IMAGE_COUNT,
      creditsGranted: SINGLE_GENERATION_PACKAGE_GENERATION_COUNT * CREDITS_PER_GENERATION
    });
    expect(pkg?.amountFen).toBe(1990);
    expect(pkg?.generationCount).toBe(3);
    expect(pkg?.imageCount).toBe(15);
    expect(pkg?.creditsGranted).toBe(60);
  });
});
