-- AlterTable
ALTER TABLE "users" ADD COLUMN     "recoveryCodeHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN     "totpLastStep" INTEGER,
ADD COLUMN     "totpSecretEnc" TEXT;

-- CreateIndex
CREATE INDEX "activity_logs_action_ip_createdAt_idx" ON "activity_logs"("action", "ip", "createdAt");

