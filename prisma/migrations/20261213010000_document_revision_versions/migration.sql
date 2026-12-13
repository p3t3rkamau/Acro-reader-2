ALTER TABLE "document_revisions"
  ADD COLUMN "versionNumber" INTEGER NOT NULL DEFAULT 1;

DROP INDEX IF EXISTS "document_revisions_documentId_revision_key";

CREATE UNIQUE INDEX "document_revisions_documentId_revision_versionNumber_key"
  ON "document_revisions"("documentId", "revision", "versionNumber");
