-- AlterTable
ALTER TABLE "approvals" ADD COLUMN     "contentItemId" UUID,
ADD COLUMN     "decisionNote" TEXT;

-- AlterTable
ALTER TABLE "content_calendar" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "title" TEXT;

-- CreateIndex
CREATE INDEX "approvals_contentItemId_idx" ON "approvals"("contentItemId");

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_contentItemId_fkey" FOREIGN KEY ("contentItemId") REFERENCES "content_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
