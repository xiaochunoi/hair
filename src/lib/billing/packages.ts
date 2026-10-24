export const CREDITS_PER_GENERATION = 20;
export const PACKAGE_IMAGE_COUNT = 5;
export const SINGLE_GENERATION_PACKAGE_AMOUNT_FEN = 1990;
export const SINGLE_GENERATION_PACKAGE_GENERATION_COUNT = 3;
export const SINGLE_GENERATION_PACKAGE_IMAGE_COUNT = PACKAGE_IMAGE_COUNT * SINGLE_GENERATION_PACKAGE_GENERATION_COUNT;
export const REFERRAL_REGISTRATIONS_PER_REWARD = 10;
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
    name: "三次生成套餐",
    displayPrice: "￥19.9",
    displayTitle: "三次生成",
    displaySubtitle: `可生成 ${SINGLE_GENERATION_PACKAGE_IMAGE_COUNT} 张图片`,
    amountFen: SINGLE_GENERATION_PACKAGE_AMOUNT_FEN,
    generationCount: SINGLE_GENERATION_PACKAGE_GENERATION_COUNT,
    imageCount: SINGLE_GENERATION_PACKAGE_IMAGE_COUNT,
    creditsGranted: generationCountToCredits(SINGLE_GENERATION_PACKAGE_GENERATION_COUNT),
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
