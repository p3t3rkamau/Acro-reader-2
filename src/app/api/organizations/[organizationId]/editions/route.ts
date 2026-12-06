import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { prisma } from '@/lib/db/prisma';
import { canEditOrganizationDocuments, getActiveOrganizationRole } from '@/lib/permissions/organization-access';
import { canUserAccessDocument } from '@/lib/permissions/document-access';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ organizationId: string }> };

const createSchema = z.object({
  documentId: z.string().min(1),
  titleOverride: z.string().trim().min(2).max(180).optional().nullable(),
  referenceNumberOverride: z.string().trim().max(120).optional().nullable(),
  descriptionOverride: z.string().trim().max(4000).optional().nullable(),
});

async function authorize(organizationId: string, userId: string) {
  const role = await getActiveOrganizationRole(organizationId, userId);
  return role;
}

export async function GET(_request: Request, context: Context) {
  const { organizationId } = await context.params;
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) return NextResponse.json({ error: 'Sign in is required.' }, { status: 401 });

  const isGlobalAdmin = session.user.role === 'ADMIN';
  const role = isGlobalAdmin ? null : await authorize(organizationId, userId);
  if (!isGlobalAdmin && !role) return NextResponse.json({ error: 'You are not a member of this organisation.' }, { status: 403 });

  const [editions, candidateDocuments] = await Promise.all([
    prisma.organizationDocumentEdition.findMany({
      where: { organizationId, archivedAt: null, document: { archivedAt: null } },
      orderBy: [{ updatedAt: 'desc' }],
      select: {
        id: true,
        documentId: true,
        titleOverride: true,
        referenceNumberOverride: true,
        descriptionOverride: true,
        createdAt: true,
        updatedAt: true,
        document: {
          select: { id: true, title: true, referenceNumber: true, description: true },
        },
        revisions: {
          orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
          select: {
            id: true,
            revision: true,
            effectiveDate: true,
            status: true,
            changeSummary: true,
            originalFileName: true,
            sizeBytes: true,
            createdAt: true,
            publishedAt: true,
          },
        },
      },
    }),
    prisma.document.findMany({
      where: {
        archivedAt: null,
        revisions: { some: { status: 'PUBLISHED' } },
      },
      orderBy: { title: 'asc' },
      select: { id: true, title: true, referenceNumber: true, description: true },
    }),
  ]);

  const visibleEditions = isGlobalAdmin
    ? editions
    : (await Promise.all(editions.map(async (edition) => ({
        edition,
        allowed: await canUserAccessDocument(userId, edition.documentId, organizationId),
      })))).filter((item) => item.allowed).map((item) => item.edition);

  const eligibleDocuments = isGlobalAdmin
    ? candidateDocuments
    : (await Promise.all(candidateDocuments.map(async (document) => ({
        document,
        allowed: await canUserAccessDocument(userId, document.id, organizationId),
      })))).filter((item) => item.allowed).map((item) => item.document);

  return NextResponse.json({
    editions: visibleEditions.map((edition) => ({
      ...edition,
      revisions: edition.revisions.map((revision) => ({
        ...revision,
        sizeBytes: revision.sizeBytes?.toString() ?? null,
      })),
    })),
    eligibleDocuments,
    canEdit: isGlobalAdmin || await canEditOrganizationDocuments(organizationId, userId),
  }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}

export async function POST(request: Request, context: Context) {
  const { organizationId } = await context.params;
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) return NextResponse.json({ error: 'Sign in is required.' }, { status: 401 });

  const userRole = session.user.role ?? 'VIEWER';
  const isGlobalAdmin = userRole === 'ADMIN';
  if (!isGlobalAdmin && !await canEditOrganizationDocuments(organizationId, userId)) {
    return NextResponse.json({ error: 'An organisation OWNER, ADMIN or EDITOR role is required.' }, { status: 403 });
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The edition details are invalid.' }, { status: 400 });

  const document = await prisma.document.findFirst({
    where: {
      id: parsed.data.documentId,
      archivedAt: null,
      revisions: { some: { status: 'PUBLISHED' } },
    },
    select: { id: true, title: true },
  });
  if (!document) return NextResponse.json({ error: 'Choose an active document with a published standard revision.' }, { status: 404 });

  if (!isGlobalAdmin && !await canUserAccessDocument(userId, document.id, organizationId)) {
    return NextResponse.json({ error: 'This organisation is not licensed for the selected standard document.' }, { status: 403 });
  }

  try {
    const existing = await prisma.organizationDocumentEdition.findUnique({
      where: { organizationId_documentId: { organizationId, documentId: document.id } },
      select: { id: true, archivedAt: true },
    });
    if (existing && !existing.archivedAt) {
      return NextResponse.json({ error: 'A custom edition already exists for this document in this organisation.' }, { status: 409 });
    }

    const edition = existing
      ? await prisma.organizationDocumentEdition.update({
          where: { id: existing.id },
          data: {
            archivedAt: null,
            titleOverride: parsed.data.titleOverride || null,
            referenceNumberOverride: parsed.data.referenceNumberOverride || null,
            descriptionOverride: parsed.data.descriptionOverride || null,
          },
          select: { id: true, documentId: true, titleOverride: true },
        })
      : await prisma.organizationDocumentEdition.create({
          data: {
            organizationId,
            documentId: document.id,
            titleOverride: parsed.data.titleOverride || null,
            referenceNumberOverride: parsed.data.referenceNumberOverride || null,
            descriptionOverride: parsed.data.descriptionOverride || null,
          },
          select: { id: true, documentId: true, titleOverride: true },
        });

    await recordAuditEvent({
      actor: { id: userId, email: session.user.email, role: userRole },
      action: existing ? 'ORGANIZATION_EDITION_REACTIVATED' : 'ORGANIZATION_EDITION_CREATED',
      entityType: 'organization_document_edition',
      entityId: edition.id,
      summary: existing ? 'Archived organisation-specific document edition reactivated.' : 'Organisation-specific document edition created.',
      metadata: { organizationId, documentId: document.id, documentTitle: document.title },
    });

    return NextResponse.json({ success: true, edition }, { status: existing ? 200 : 201 });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P2002') return NextResponse.json({ error: 'A custom edition already exists for this document in this organisation.' }, { status: 409 });
    console.error('[AcroReader] Organisation edition creation failed:', error);
    return NextResponse.json({ error: 'Could not create the organisation edition.' }, { status: 500 });
  }
}
