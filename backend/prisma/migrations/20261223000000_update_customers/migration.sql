-- AlterTable
ALTER TABLE "customers"
ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "customers_name_idx" ON "customers"("name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "customers_isActive_idx" ON "customers"("isActive");

