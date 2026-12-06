import { head } from '@vercel/blob';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canEditOrganizationDocuments } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import { canUserAccessDocument } from '@/lib/permissions/document-access';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ organizationId: string; editionId: string }> };
const uploadSchema = z.object({
  pathname: z.string().min(1).max(600),
  revision: z.string().trim().min(1).max(40),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  originalFileName: z.string().trim().min(1).max(255),
  changeSummary: z.string().trim().max(4000).optional().nullable(),
});
const publishSchema = z.object({ action: z.literal('publish'), revisionId: z.string().min(1) });

async function canEdit(organizationId: string, userId: string, role: string) {
  return role === 'ADMIN' || canEditOrganizationDocuments(organizationId, userId);
}

async function verifyPdf(url: string, token: string) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Range: 'bytes=0-1023' },
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if ((response.status !== 200 && response.status !== 206) || !response.body) {
    throw new Error('The uploaded PDF could not be read for verification.');
  }
  const reader = response.body.getReader();
  try {
    const { value } = await reader.read();
    const header = new TextDecoder().decode(value?.slice(0, 1024) ?? new Uint8Array());
    if (!header.includes('%PDF-')) throw new Error('The uploaded file does not contain a valid PDF header.');
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function POST(request: Request, context: Context) {
  const { organizationId, editionId } = await context.params;
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) return NextResponse.json({ error: 'Sign in is required.' }, { status: 401 });
  const userRole = session.user.role ?? 'VIEWER';
  if (!await canEdit(organizationId, userId, userRole)) {
    return NextResponse.json({ error: 'An organisation OWNER, ADMIN or EDITOR role is required.' }, { status: 403 });
  }

  const parsed = uploadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The revision details are invalid.' }, { status: 400 });

  const effectiveDate = new Date(`${parsed.data.effectiveDate}T00:00:00.000Z`);
  if (!Number.isFinite(effectiveDate.getTime()) || effectiveDate.toISOString().slice(0, 10) !== parsed.data.effectiveDate) {
    return NextResponse.json({ error: 'Enter a valid effective date.' }, { status: 400 });
  }

  const edition = await prisma.organizationDocumentEdition.findFirst({
    where: { id: editionId, organizationId, archivedAt: null },
    select: { id: true, documentId: true },
  });
  if (!edition) return NextResponse.json({ error: 'The organisation edition could not be found.' }, { status: 404 });
  if (userRole !== 'ADMIN' && !await canUserAccessDocument(userId, edition.documentId, organizationId)) {
    return NextResponse.json({ error: 'This organisation is no longer licensed for the selected document.' }, { status: 403 });
  }

  const expectedPrefix = `acroreader/organization-editions/${organizationId}/`;
  if (!parsed.data.pathname.startsWith(expectedPrefix)) {
    return NextResponse.json({ error: 'The uploaded file does not belong to this organisation.' }, { status: 400 });
  }

  const token = process.env.ACROR_READ_WRITE_TOKEN;
  if (!token) return NextResponse.json({ error: 'Private Blob storage is not configured.' }, { status: 503 });

  try {
    const blob = await head(parsed.data.pathname, { token });
    const hostname = new URL(blob.url).hostname;
    if (
      blob.pathname !== parsed.data.pathname ||
      !hostname.endsWith('.private.blob.vercel-storage.com') ||
      blob.contentType !== 'application/pdf'
    ) {
      return NextResponse.json({ error: 'The uploaded file could not be verified in private PDF storage.' }, { status: 409 });
    }
    await verifyPdf(blob.url, token);

    const revision = await prisma.organizationDocumentEditionRevision.create({
      data: {
        editionId,
        revision: parsed.data.revision,
        effectiveDate,
        status: 'DRAFT',
        changeSummary: parsed.data.changeSummary || null,
        storagePath: blob.pathname,
        fileUrl: blob.url,
        storageVisibility: 'PRIVATE',
        originalFileName: parsed.data.originalFileName,
        mimeType: 'application/pdf',
        sizeBytes: BigInt(blob.size),
        uploadedById: userId === 'acroreader-admin' ? null : userId,
      },
      select: { id: true, revision: true, status: true, effectiveDate: true },
    });

    await recordAuditEvent({
      actor: { id: userId, email: session.user.email, role: userRole },
      action: 'ORGANIZATION_EDITION_REVISION_UPLOADED',
      entityType: 'organization_document_edition_revision',
      entityId: revision.id,
      summary: 'Private organisation edition revision uploaded as a draft.',
      metadata: { organizationId, editionId, revision: revision.revision },
    });

    return NextResponse.json({ success: true, revision }, { status: 201 });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P2002') return NextResponse.json({ error: 'That revision number already exists, or this file has already been registered.' }, { status: 409 });
    console.error('[AcroReader] Organisation edition revision registration failed:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not register the uploaded PDF.' }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: Context) {
  const { organizationId, editionId } = await context.params;
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) return NextResponse.json({ error: 'Sign in is required.' }, { status: 401 });
  const userRole = session.user.role ?? 'VIEWER';
  if (!await canEdit(organizationId, userId, userRole)) {
    return NextResponse.json({ error: 'An organisation OWNER, ADMIN or EDITOR role is required.' }, { status: 403 });
  }

  const parsed = publishSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The publish request is invalid.' }, { status: 400 });

  const target = await prisma.organizationDocumentEditionRevision.findFirst({
    where: {
      id: parsed.data.revisionId,
      editionId,
      edition: { is: { organizationId, archivedAt: null } },
    },
    select: { id: true, status: true, storageVisibility: true, storagePath: true, fileUrl: true, edition: { select: { documentId: true } } },
  });
  if (!target) return NextResponse.json({ error: 'The revision could not be found.' }, { status: 404 });
  if (userRole !== 'ADMIN' && !await canUserAccessDocument(userId, target.edition.documentId, organizationId)) {
    return NextResponse.json({ error: 'This organisation is no longer licensed for the selected document.' }, { status: 403 });
  }
  if (target.status !== 'DRAFT' || target.storageVisibility !== 'PRIVATE' || !target.storagePath || !target.fileUrl) {
    return NextResponse.json({ error: 'Only a verified private draft revision can be published.' }, { status: 409 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.organizationDocumentEditionRevision.updateMany({
        where: { editionId, status: 'PUBLISHED' },
        data: { status: 'SUPERSEDED' },
      });
      await tx.organizationDocumentEditionRevision.update({
        where: { id: target.id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });
    });

    await recordAuditEvent({
      actor: { id: userId, email: session.user.email, role: userRole },
      action: 'ORGANIZATION_EDITION_REVISION_PUBLISHED',
      entityType: 'organization_document_edition_revision',
      entityId: target.id,
      summary: 'Organisation-specific document revision published.',
      metadata: { organizationId, editionId },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[AcroReader] Organisation edition publish failed:', error);
    return NextResponse.json({ error: 'Could not publish this revision.' }, { status: 500 });
  }
}
