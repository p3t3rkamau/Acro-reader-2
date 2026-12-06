CREATE TABLE "document_share_links" (
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "createdByEmail" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "allowPrint" BOOLEAN NOT NULL DEFAULT false,
  "allowDownload" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "document_share_links_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_share_link_items" (
  "id" TEXT NOT NULL,
  "linkId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "revisionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_share_link_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_share_links_tokenHash_key" ON "document_share_links"("tokenHash");
CREATE INDEX "document_share_links_expiresAt_revokedAt_idx" ON "document_share_links"("expiresAt", "revokedAt");
CREATE UNIQUE INDEX "document_share_link_items_linkId_documentId_key" ON "document_share_link_items"("linkId", "documentId");
CREATE INDEX "document_share_link_items_documentId_revisionId_idx" ON "document_share_link_items"("documentId", "revisionId");

ALTER TABLE "document_share_link_items"
  ADD CONSTRAINT "document_share_link_items_linkId_fkey"
  FOREIGN KEY ("linkId") REFERENCES "document_share_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_share_link_items"
  ADD CONSTRAINT "document_share_link_items_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_share_link_items"
  ADD CONSTRAINT "document_share_link_items_revisionId_fkey"
  FOREIGN KEY ("revisionId") REFERENCES "document_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
