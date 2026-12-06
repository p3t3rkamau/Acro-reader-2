CREATE TABLE "organization_document_editions" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "titleOverride" TEXT,
  "referenceNumberOverride" TEXT,
  "descriptionOverride" TEXT,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "organization_document_editions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "organization_document_edition_revisions" (
  "id" TEXT NOT NULL,
  "editionId" TEXT NOT NULL,
  "revision" TEXT NOT NULL,
  "effectiveDate" TIMESTAMP(3) NOT NULL,
  "status" "RevisionStatus" NOT NULL DEFAULT 'DRAFT',
  "changeSummary" TEXT,
  "storagePath" TEXT,
  "fileUrl" TEXT,
  "storageVisibility" "StorageVisibility" NOT NULL DEFAULT 'PRIVATE',
  "originalFileName" TEXT,
  "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
  "sizeBytes" BIGINT,
  "checksum" TEXT,
  "uploadedById" TEXT,
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "organization_document_edition_revisions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organization_document_editions_organizationId_documentId_key"
  ON "organization_document_editions"("organizationId", "documentId");
CREATE INDEX "organization_document_editions_documentId_idx"
  ON "organization_document_editions"("documentId");
CREATE INDEX "organization_document_editions_organizationId_archivedAt_idx"
  ON "organization_document_editions"("organizationId", "archivedAt");

CREATE UNIQUE INDEX "organization_document_edition_revisions_storagePath_key"
  ON "organization_document_edition_revisions"("storagePath");
CREATE UNIQUE INDEX "organization_document_edition_revisions_editionId_revision_key"
  ON "organization_document_edition_revisions"("editionId", "revision");
CREATE INDEX "organization_document_edition_revisions_editionId_status_effectiveDate_idx"
  ON "organization_document_edition_revisions"("editionId", "status", "effectiveDate");
CREATE INDEX "organization_document_edition_revisions_uploadedById_idx"
  ON "organization_document_edition_revisions"("uploadedById");

ALTER TABLE "organization_document_editions"
  ADD CONSTRAINT "organization_document_editions_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_document_editions"
  ADD CONSTRAINT "organization_document_editions_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_document_edition_revisions"
  ADD CONSTRAINT "organization_document_edition_revisions_editionId_fkey"
  FOREIGN KEY ("editionId") REFERENCES "organization_document_editions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_document_edition_revisions"
  ADD CONSTRAINT "organization_document_edition_revisions_uploadedById_fkey"
  FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
