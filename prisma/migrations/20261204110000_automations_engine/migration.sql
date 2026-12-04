-- AlterTable
ALTER TABLE "automation_executions" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "automation_rules" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "description" TEXT;

-- CreateIndex
CREATE INDEX "automation_executions_ruleId_createdAt_idx" ON "automation_executions"("ruleId", "createdAt");

-- CreateIndex
CREATE INDEX "automation_executions_createdAt_idx" ON "automation_executions"("createdAt");

