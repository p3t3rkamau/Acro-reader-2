import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canUserAccessDocument } from '@/lib/permissions/document-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ editionId: string }> };

async function deliver(request: Request, context: Context, method: 'GET' | 'HEAD') {
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) {
    return NextResponse.json({ error: 'An authorised viewer session is required.' }, { status: 401 });
  }

  const { editionId } = await context.params;
  const requestUrl = new URL(request.url);
  const revisionId = requestUrl.searchParams.get('revision');
  if (!revisionId) return NextResponse.json({ error: 'An exact edition revision is required.' }, { status: 400 });

  const edition = await prisma.organizationDocumentEdition.findFirst({
    where: {
      id: editionId,
      archivedAt: null,
      organization: {
        memberships: session.user.role === 'ADMIN'
          ? undefined
          : { some: { userId, status: 'ACTIVE' } },
      },
      document: { archivedAt: null },
      revisions: {
        some: {
          id: revisionId,
          status: { in: ['PUBLISHED', 'SUPERSEDED'] },
          storageVisibility: 'PRIVATE',
        },
      },
    },
    select: {
      id: true,
      organizationId: true,
      documentId: true,
      document: { select: { id: true, archivedAt: true } },
      revisions: {
        where: {
          id: revisionId,
          status: { in: ['PUBLISHED', 'SUPERSEDED'] },
          storageVisibility: 'PRIVATE',
        },
        take: 1,
        select: {
          id: true,
          storagePath: true,
          fileUrl: true,
          mimeType: true,
        },
      },
    },
  });

  if (!edition) return NextResponse.json({ error: 'The organisation edition is unavailable.' }, { status: 404 });

  if (session.user.role !== 'ADMIN') {
    const allowed = await canUserAccessDocument(userId, edition.documentId, edition.organizationId);
    if (!allowed) return NextResponse.json({ error: 'Your organisation licence does not cover this document.' }, { status: 403 });
  }

  const revision = edition.revisions[0];
  if (!revision?.storagePath || !revision.fileUrl) {
    return NextResponse.json({ error: 'The selected edition revision is unavailable.' }, { status: 404 });
  }

  let blobUrl: URL;
  try {
    blobUrl = new URL(revision.fileUrl);
  } catch {
    return NextResponse.json({ error: 'The edition storage record is invalid.' }, { status: 500 });
  }

  if (blobUrl.protocol !== 'https:' || !blobUrl.hostname.endsWith('.private.blob.vercel-storage.com')) {
    return NextResponse.json({ error: 'The edition storage record is invalid.' }, { status: 500 });
  }

  const token = process.env.ACROR_READ_WRITE_TOKEN;
  if (!token) return NextResponse.json({ error: 'Private document storage is not configured.' }, { status: 503 });

  const headers = new Headers({ Authorization: `Bearer ${token}` });
  const range = request.headers.get('range');
  const ifRange = request.headers.get('if-range');
  if (range) headers.set('Range', range);
  if (ifRange) headers.set('If-Range', ifRange);

  let upstream: Response;
  try {
    upstream = await fetch(blobUrl, { method, headers, cache: 'no-store', redirect: 'error' });
  } catch (error) {
    console.error('[AcroReader] Organisation edition file delivery failed:', error);
    return NextResponse.json({ error: 'Could not retrieve the organisation edition.' }, { status: 502 });
  }

  if (![200, 206, 416].includes(upstream.status)) {
    return NextResponse.json({ error: 'Organisation edition delivery failed.' }, { status: upstream.status === 404 ? 404 : 502 });
  }

  const responseHeaders = new Headers();
  for (const name of ['accept-ranges', 'content-range', 'content-length', 'content-type', 'etag', 'last-modified']) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  responseHeaders.set('Content-Type', revision.mimeType || 'application/pdf');
  responseHeaders.set('Content-Disposition', 'inline');
  responseHeaders.set('Cache-Control', 'private, no-store, max-age=0');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  responseHeaders.set('Referrer-Policy', 'no-referrer');

  return new Response(method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers: responseHeaders });
}

export async function GET(request: Request, context: Context) {
  return deliver(request, context, 'GET');
}

export async function HEAD(request: Request, context: Context) {
  return deliver(request, context, 'HEAD');
}
