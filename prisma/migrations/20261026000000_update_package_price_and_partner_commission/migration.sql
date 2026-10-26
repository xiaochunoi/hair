-- Cancel unpaid checkout sessions created with the previous package price.
UPDATE "RechargeOrder"
SET "status" = 'cancelled', "updatedAt" = CURRENT_TIMESTAMP
WHERE "status" = 'created'
  AND "packageId" = 'single_generation'
  AND "amountFen" <> 990;

-- New partners default to a fixed ¥5 commission per successful recharge.
ALTER TABLE "Partner"
ALTER COLUMN "fixedCommissionFen" SET DEFAULT 500;

-- Move partners still using the previous default to the new default.
-- Existing commission records keep their original snapshots and amounts.
UPDATE "Partner"
SET "fixedCommissionFen" = 500, "updatedAt" = CURRENT_TIMESTAMP
WHERE "fixedCommissionFen" = 1000;
