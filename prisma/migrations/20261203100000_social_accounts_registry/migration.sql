-- DropIndex
DROP INDEX "social_accounts_clientId_idx";

-- AlterTable
ALTER TABLE "social_accounts" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" UUID,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "label" TEXT,
ADD COLUMN     "managedBy" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "source" TEXT,
ADD COLUMN     "sourceUrl" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'PENDIENTE',
ADD COLUMN     "url" TEXT;

-- CreateIndex
CREATE INDEX "social_accounts_clientId_status_idx" ON "social_accounts"("clientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "social_accounts_clientId_platform_handle_key" ON "social_accounts"("clientId", "platform", "handle");

-- AddForeignKey
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

