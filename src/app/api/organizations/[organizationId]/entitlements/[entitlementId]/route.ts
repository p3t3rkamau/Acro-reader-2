import { NextResponse } from 'next/server';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canManageLicensing } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

type Context = { params: Promise<{ organizationId: string; entitlementId: string }> };

export async function DELETE(_request: Request, context: Context) {
  const { organizationId, entitlementId } = await context.params;
  const session = await getViewerSession();

  if (!session || !session.user.id) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }
  const allowed = session.user.role === 'ADMIN' ||
    await canManageLicensing(organizationId, session.user.id);
  if (!allowed) return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });

  const result = await prisma.organizationEntitlement.updateMany({
    where: { id: entitlementId, organizationId, status: 'ACTIVE' },
    data: { status: 'REVOKED', revokedAt: new Date() },
  });

  if (result.count !== 1) {
    return NextResponse.json({ error: 'An active licence was not found.' }, { status: 404 });
  }

  await recordAuditEvent({ actor: { id: session.user.id, email: session.user.email, role: session.user.role }, action: 'LICENCE_REVOKED', entityType: 'organization_entitlement', entityId: entitlementId, summary: 'Organisation licence revoked.', metadata: { organizationId } });

  return NextResponse.json({ success: true });
}
