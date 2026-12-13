CREATE TABLE "document_category_variants" (
  "categoryId" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_category_variants_pkey" PRIMARY KEY ("categoryId", "variantId")
);

CREATE INDEX "document_category_variants_variantId_idx"
  ON "document_category_variants"("variantId");

ALTER TABLE "document_category_variants"
  ADD CONSTRAINT "document_category_variants_categoryId_fkey"
  FOREIGN KEY ("categoryId") REFERENCES "document_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "document_category_variants"
  ADD CONSTRAINT "document_category_variants_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "aircraft_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Correct the two QRH folders shown in the catalogue: they belong to Dash 8-100.
-- If the legacy variant mapping is not present, no row is inserted and the admin
-- can assign the folders manually without risking an incorrect aircraft mapping.
INSERT INTO "document_category_variants" ("categoryId", "variantId")
SELECT category."id", variant."id"
FROM "document_categories" AS category
JOIN "document_categories" AS parent ON parent."id" = category."parentId"
JOIN "aircraft_variants" AS variant ON variant."legacySeriesCode" = 'DASH_100'
WHERE LOWER(parent."title") = 'qrh'
  AND LOWER(category."title") IN ('102 series', 'dash 8 100, 106 series')
ON CONFLICT ("categoryId", "variantId") DO NOTHING;
