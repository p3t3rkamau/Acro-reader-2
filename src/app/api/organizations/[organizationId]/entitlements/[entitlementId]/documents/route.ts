import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canManageLicensing } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

type Context = { params: Promise<{ organizationId: string; entitlementId: string }> };
const schema = z.object({ documentId: z.string().min(1) });

async function authorize(organizationId: string) {
  const session = await getViewerSession();
  if (!session || !session.user.id) return false;
  if (session.user.role === 'ADMIN') return true;
  return canManageLicensing(organizationId, session.user.id);
}

export async function POST(request: Request, context: Context) {
  const { organizationId, entitlementId } = await context.params;
  const session = await getViewerSession();
  if (!await authorize(organizationId)) {
    return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'A valid document ID is required.' }, { status: 400 });

  const [entitlement, document] = await Promise.all([
    prisma.organizationEntitlement.findFirst({
      where: { id: entitlementId, organizationId, status: 'ACTIVE' },
      select: { id: true },
    }),
    prisma.document.findUnique({ where: { id: parsed.data.documentId }, select: { id: true } }),
  ]);

  if (!entitlement) return NextResponse.json({ error: 'An active organisation licence was not found.' }, { status: 404 });
  if (!document) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });

  try {
    const result = await prisma.documentEntitlement.createMany({ data: [{ entitlementId, documentId: document.id }], skipDuplicates: true });
    if (result.count) await recordAuditEvent({ actor: { id: session?.user.id, email: session?.user.email, role: session?.user.role }, action: 'DOCUMENT_GRANT_ADDED', entityType: 'document_entitlement', entityId: entitlementId, summary: 'Document-level licence exception added.', metadata: { organizationId, documentId: document.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[AcroReader] Document licence grant failed:', error);
    return NextResponse.json({ error: 'Could not grant document access.' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: Context) {
  const { organizationId, entitlementId } = await context.params;
  const session = await getViewerSession();
  if (!await authorize(organizationId)) {
    return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'A valid document ID is required.' }, { status: 400 });

  const entitlement = await prisma.organizationEntitlement.findFirst({
    where: { id: entitlementId, organizationId },
    select: { id: true },
  });
  if (!entitlement) return NextResponse.json({ error: 'Licence not found.' }, { status: 404 });

  const result = await prisma.documentEntitlement.deleteMany({ where: { entitlementId, documentId: parsed.data.documentId } });
  if (result.count) await recordAuditEvent({ actor: { id: session?.user.id, email: session?.user.email, role: session?.user.role }, action: 'DOCUMENT_GRANT_REMOVED', entityType: 'document_entitlement', entityId: entitlementId, summary: 'Document-level licence exception removed.', metadata: { organizationId, documentId: parsed.data.documentId } });

  return NextResponse.json({ success: true });
}
