import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canManageLicensing } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';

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
    await prisma.documentEntitlement.createMany({
      data: [{ entitlementId, documentId: document.id }],
      skipDuplicates: true,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[AcroReader] Document licence grant failed:', error);
    return NextResponse.json({ error: 'Could not grant document access.' }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: Context) {
  const { organizationId, entitlementId } = await context.params;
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

  await prisma.documentEntitlement.deleteMany({
    where: { entitlementId, documentId: parsed.data.documentId },
  });

  return NextResponse.json({ success: true });
}
