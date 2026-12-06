import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canEditOrganizationDocuments } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

type Context = { params: Promise<{ organizationId: string; editionId: string }> };

export async function PATCH(request: Request, context: Context) {
  const { organizationId, editionId } = await context.params;
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) return NextResponse.json({ error: 'Sign in is required.' }, { status: 401 });

  const userRole = session.user.role ?? 'VIEWER';
  if (userRole !== 'ADMIN' && !await canEditOrganizationDocuments(organizationId, userId)) {
    return NextResponse.json({ error: 'An organisation OWNER, ADMIN or EDITOR role is required.' }, { status: 403 });
  }

  const parsed = z.object({ action: z.literal('restore-standard') }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The edition action is invalid.' }, { status: 400 });

  const edition = await prisma.organizationDocumentEdition.findFirst({
    where: { id: editionId, organizationId },
    select: { id: true, archivedAt: true, document: { select: { title: true } } },
  });
  if (!edition) return NextResponse.json({ error: 'The organisation edition could not be found.' }, { status: 404 });
  if (edition.archivedAt) return NextResponse.json({ success: true, alreadyArchived: true });

  await prisma.organizationDocumentEdition.update({
    where: { id: editionId },
    data: { archivedAt: new Date() },
  });

  await recordAuditEvent({
    actor: { id: userId, email: session.user.email, role: userRole },
    action: 'ORGANIZATION_EDITION_ARCHIVED',
    entityType: 'organization_document_edition',
    entityId: editionId,
    summary: 'Organisation custom edition archived; standard document restored for this organisation.',
    metadata: { organizationId, documentTitle: edition.document.title },
  });

  return NextResponse.json({ success: true });
}
