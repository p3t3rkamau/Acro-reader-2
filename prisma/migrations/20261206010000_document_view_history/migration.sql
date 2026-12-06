CREATE TABLE "document_view_history" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL,
  "revisionId" TEXT NOT NULL,
  "lastPage" INTEGER NOT NULL DEFAULT 1,
  "lastOpenedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "openCount" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_view_history_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_view_history_userId_revisionId_key"
  ON "document_view_history"("userId", "revisionId");
CREATE INDEX "document_view_history_userId_lastOpenedAt_idx"
  ON "document_view_history"("userId", "lastOpenedAt");
CREATE INDEX "document_view_history_documentId_idx"
  ON "document_view_history"("documentId");

ALTER TABLE "document_view_history"
  ADD CONSTRAINT "document_view_history_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_view_history"
  ADD CONSTRAINT "document_view_history_documentId_fkey"
  FOREIGN KEY ("documentId") REFERENCES "documents"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_view_history"
  ADD CONSTRAINT "document_view_history_revisionId_fkey"
  FOREIGN KEY ("revisionId") REFERENCES "document_revisions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
