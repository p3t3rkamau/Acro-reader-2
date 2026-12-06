import { issueSignedToken, presignUrl } from '@vercel/blob';
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canEditOrganizationDocuments } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import { canUserAccessDocument } from '@/lib/permissions/document-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ organizationId: string }> };
const MAX_PDF_SIZE = 5 * 1024 * 1024 * 1024;

const requestSchema = z.object({
  editionId: z.string().min(1),
  originalFileName: z.string().trim().min(1).max(255).regex(/\.pdf$/i),
  revision: z.string().trim().min(1).max(40),
  fileSize: z.number().int().positive().max(MAX_PDF_SIZE),
});

function safeFilename(value: string) {
  const filename = value.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(-160);
  if (!filename || !filename.toLowerCase().endsWith('.pdf')) throw new Error('Choose a valid PDF filename.');
  return filename;
}

export async function POST(request: Request, context: Context) {
  const { organizationId } = await context.params;
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) return NextResponse.json({ error: 'Sign in is required.' }, { status: 401 });

  const isGlobalAdmin = session.user.role === 'ADMIN';
  if (!isGlobalAdmin && !await canEditOrganizationDocuments(organizationId, userId)) {
    return NextResponse.json({ error: 'An organisation OWNER, ADMIN or EDITOR role is required.' }, { status: 403 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The PDF upload details are invalid.' }, { status: 400 });

  const edition = await prisma.organizationDocumentEdition.findFirst({
    where: { id: parsed.data.editionId, organizationId, archivedAt: null },
    select: { id: true, documentId: true },
  });
  if (!edition) return NextResponse.json({ error: 'The organisation edition could not be found.' }, { status: 404 });
  const duplicateRevision = await prisma.organizationDocumentEditionRevision.findUnique({
    where: { editionId_revision: { editionId: edition.id, revision: parsed.data.revision } },
    select: { id: true },
  });
  if (duplicateRevision) return NextResponse.json({ error: 'That revision number already exists for this edition.' }, { status: 409 });
  if (!isGlobalAdmin && !await canUserAccessDocument(userId, edition.documentId, organizationId)) {
    return NextResponse.json({ error: 'This organisation is no longer licensed for the selected document.' }, { status: 403 });
  }

  const privateToken = process.env.ACROR_READ_WRITE_TOKEN;
  if (!privateToken) return NextResponse.json({ error: 'Private Blob storage is not configured.' }, { status: 503 });

  try {
    const pathname = `acroreader/organization-editions/${organizationId}/${randomUUID()}-${safeFilename(parsed.data.originalFileName)}`;
    const validUntil = Date.now() + 15 * 60 * 1000;
    const signedToken = await issueSignedToken({
      pathname,
      operations: ['put'],
      validUntil,
      allowedContentTypes: ['application/pdf'],
      maximumSizeInBytes: parsed.data.fileSize,
      token: privateToken,
    });
    const { presignedUrl } = await presignUrl(signedToken, {
      pathname,
      operation: 'put',
      access: 'private',
      validUntil,
      allowedContentTypes: ['application/pdf'],
      maximumSizeInBytes: parsed.data.fileSize,
    });
    return NextResponse.json({ pathname, presignedUrl, validUntil });
  } catch (error) {
    console.error('[AcroReader] Organisation edition upload URL failed:', error);
    return NextResponse.json({ error: 'Could not prepare the private PDF upload.' }, { status: 500 });
  }
}
