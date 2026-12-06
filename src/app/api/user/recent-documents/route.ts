import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canUserAccessDocument } from '@/lib/permissions/document-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getViewerSession();
  if (!session || session.user.role !== 'VIEWER' || !session.user.id) {
    return NextResponse.json({ items: [] }, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  const history = await prisma.documentViewHistory.findMany({
    where: {
      userId: session.user.id,
      document: { archivedAt: null },
      revision: { status: { in: ['PUBLISHED', 'SUPERSEDED'] } },
    },
    orderBy: { lastOpenedAt: 'desc' },
    take: 30,
    select: {
      id: true,
      documentId: true,
      revisionId: true,
      lastPage: true,
      lastOpenedAt: true,
      document: {
        select: { title: true, referenceNumber: true },
      },
      revision: {
        select: { revision: true, effectiveDate: true },
      },
    },
  });

  const access = await Promise.all(
    [...new Set(history.map((item) => item.documentId))].map(async (documentId) => [
      documentId,
      await canUserAccessDocument(session.user.id, documentId),
    ] as const),
  );
  const accessibleDocuments = new Set(access.filter(([, allowed]) => allowed).map(([documentId]) => documentId));

  const origin = new URL(request.url).origin;
  const items = history
    .filter((item) => accessibleDocuments.has(item.documentId))
    .slice(0, 8)
    .map((item) => {
      const fileUrl = new URL(
        `/api/documents/${encodeURIComponent(item.documentId)}/file?revision=${encodeURIComponent(item.revisionId)}`,
        origin,
      ).toString();

      return {
        id: item.id,
        title: item.document.title,
        referenceNumber: item.document.referenceNumber,
        revision: item.revision.revision,
        effectiveDate: item.revision.effectiveDate.toISOString().slice(0, 10),
        lastPage: item.lastPage,
        lastOpenedAt: item.lastOpenedAt.toISOString(),
        href: `/reader?${new URLSearchParams({ url: fileUrl, page: String(item.lastPage) }).toString()}`,
      };
    });

  return NextResponse.json(
    { items },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
  );
}
