import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canUserAccessDocument } from '@/lib/permissions/document-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getViewerSession();
  if (!session || session.user.role !== 'VIEWER' || !session.user.id) {
    return NextResponse.json({ error: 'An authenticated viewer account is required.' }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const documentId = params.get('documentId');
  const revisionId = params.get('revisionId');
  if (!documentId || documentId.length > 100 || !revisionId || revisionId.length > 100) {
    return NextResponse.json({ error: 'Invalid document progress details.' }, { status: 400 });
  }
  const revision = await prisma.documentRevision.findFirst({
    where: { id: revisionId, documentId, status: { in: ['PUBLISHED', 'SUPERSEDED'] }, document: { archivedAt: null } },
    select: { id: true },
  });
  if (!revision || !await canUserAccessDocument(session.user.id, documentId)) {
    return NextResponse.json({ error: 'You are not authorised to read progress for this document.' }, { status: 403 });
  }
  const progress = await prisma.documentViewHistory.findUnique({
    where: { userId_revisionId: { userId: session.user.id, revisionId } },
    select: { lastPage: true },
  });
  return NextResponse.json({ page: progress?.lastPage ?? 1 });
}

export async function POST(request: Request) {
  const session = await getViewerSession();
  if (!session || session.user.role !== 'VIEWER' || !session.user.id) {
    return NextResponse.json({ error: 'An authenticated viewer account is required.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const { documentId, revisionId, page, opened } = payload;

  if (
    typeof documentId !== 'string' || documentId.length < 1 || documentId.length > 100 ||
    typeof revisionId !== 'string' || revisionId.length < 1 || revisionId.length > 100 ||
    !Number.isSafeInteger(page) || (page as number) < 1 || (page as number) > 100000 ||
    (opened !== undefined && typeof opened !== 'boolean')
  ) {
    return NextResponse.json({ error: 'Invalid document progress details.' }, { status: 400 });
  }

  const revision = await prisma.documentRevision.findFirst({
    where: {
      id: revisionId,
      documentId,
      status: { in: ['PUBLISHED', 'SUPERSEDED'] },
      document: { archivedAt: null },
    },
    select: { id: true },
  });

  if (!revision || !await canUserAccessDocument(session.user.id, documentId)) {
    return NextResponse.json({ error: 'You are not authorised to record progress for this document.' }, { status: 403 });
  }

  const now = new Date();
  const isNewOpen = opened === true;

  await prisma.documentViewHistory.upsert({
    where: {
      userId_revisionId: {
        userId: session.user.id,
        revisionId,
      },
    },
    create: {
      userId: session.user.id,
      documentId,
      revisionId,
      lastPage: page as number,
      lastOpenedAt: now,
      openCount: isNewOpen ? 1 : 0,
    },
    update: {
      lastPage: page as number,
      ...(isNewOpen ? { lastOpenedAt: now, openCount: { increment: 1 } } : {}),
    },
  });

  return NextResponse.json({ ok: true });
}
