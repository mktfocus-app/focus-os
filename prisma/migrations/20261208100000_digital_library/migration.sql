-- DropIndex
DROP INDEX "creative_assets_clientId_idx";

-- AlterTable
ALTER TABLE "creative_assets" ADD COLUMN     "brandId" UUID,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'OTRO',
ADD COLUMN     "sha256" TEXT,
ADD COLUMN     "sizeBytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "uploadedById" UUID,
ADD COLUMN     "url" TEXT;

-- CreateTable
CREATE TABLE "creative_asset_blobs" (
    "assetId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "creative_asset_blobs_pkey" PRIMARY KEY ("assetId")
);

-- CreateIndex
CREATE INDEX "creative_asset_blobs_clientId_idx" ON "creative_asset_blobs"("clientId");

-- CreateIndex
CREATE INDEX "creative_assets_clientId_kind_idx" ON "creative_assets"("clientId", "kind");

-- AddForeignKey
ALTER TABLE "creative_assets" ADD CONSTRAINT "creative_assets_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_assets" ADD CONSTRAINT "creative_assets_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creative_asset_blobs" ADD CONSTRAINT "creative_asset_blobs_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "creative_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Aislamiento por cliente (RLS) para la tabla nueva de archivos, igual que el resto de tablas con clientId.
ALTER TABLE "creative_asset_blobs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "creative_asset_blobs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "creative_asset_blobs"
  USING (app_is_admin() OR "clientId"::text = ANY (app_client_ids()))
  WITH CHECK (app_is_admin() OR "clientId"::text = ANY (app_client_ids()));
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'focus_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "creative_asset_blobs" TO focus_app;
  END IF;
END $$;
