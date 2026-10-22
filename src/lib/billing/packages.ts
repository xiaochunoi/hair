export const CREDITS_PER_GENERATION = 20;
export const PACKAGE_IMAGE_COUNT = 5;
export const SINGLE_GENERATION_PACKAGE_AMOUNT_FEN = 1990;
export const REFERRAL_REGISTRATIONS_PER_REWARD = 15;
export const REFERRAL_REWARD_GENERATION_COUNT = 1;
export const IMAGE_CREDIT_COST = CREDITS_PER_GENERATION / PACKAGE_IMAGE_COUNT;
export const PACKAGE_CREDIT_COST = CREDITS_PER_GENERATION;

export function creditsToGenerationCount(credits: number) {
  return Math.floor(Math.max(0, credits) / CREDITS_PER_GENERATION);
}

export function generationCountToCredits(generationCount: number) {
  return generationCount * CREDITS_PER_GENERATION;
}

export const RECHARGE_PACKAGES = [
  {
    id: "single_generation",
    name: "单次生成套餐",
    displayPrice: "￥19.9",
    displayTitle: "一次生成",
    displaySubtitle: "可生成 5 张图片",
    amountFen: SINGLE_GENERATION_PACKAGE_AMOUNT_FEN,
    generationCount: 1,
    imageCount: 5,
    creditsGranted: generationCountToCredits(1),
    featured: true
  }
] as const;

export type RechargePackageId = (typeof RECHARGE_PACKAGES)[number]["id"];

export function getRechargePackage(packageId: string) {
  return RECHARGE_PACKAGES.find((item) => item.id === packageId) ?? null;
}

export function toPublicRechargePackage(pkg: (typeof RECHARGE_PACKAGES)[number]) {
  return {
    id: pkg.id,
    name: pkg.name,
    displayPrice: pkg.displayPrice,
    displayTitle: pkg.displayTitle,
    displaySubtitle: pkg.displaySubtitle,
    amountFen: pkg.amountFen,
    generationCount: pkg.generationCount,
    imageCount: pkg.imageCount,
    featured: pkg.featured
  };
}

export function listPublicRechargePackages() {
  return RECHARGE_PACKAGES.map(toPublicRechargePackage);
}
