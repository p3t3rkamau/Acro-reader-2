import { NextResponse } from 'next/server';
import { auth } from '../../../../../../../auth';
import { prisma } from '@/lib/db/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ organizationId: string }> };

export async function GET(_request: Request, context: Context) {
  const session = await auth();
  if (session?.user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  }
  const { organizationId } = await context.params;
  const entitlementIds = (await prisma.organizationEntitlement.findMany({
    where: { organizationId }, select: { id: true },
  })).map((item) => item.id);
  if (!entitlementIds.length) return NextResponse.json({ events: [] });
  const events = await prisma.auditEvent.findMany({
    where: {
      entityId: { in: entitlementIds },
      entityType: { in: ['organization_entitlement', 'document_entitlement'] },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 500,
  });
  return NextResponse.json({ events });
}
