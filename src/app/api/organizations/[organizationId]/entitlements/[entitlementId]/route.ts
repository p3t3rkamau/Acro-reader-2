import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';
type Context = { params: Promise<{ organizationId: string; entitlementId: string }> };
const actionSchema = z.object({ action: z.enum(['SUSPEND', 'REACTIVATE', 'REVOKE']) });

export async function PATCH(request: Request, context: Context) {
  const { organizationId, entitlementId } = await context.params;
  const session = await getViewerSession();
  if (!session || session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Only the global AcroReader administrator can change commercial licences.' }, { status: 403 });
  }

  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose suspend, reactivate or revoke.' }, { status: 400 });

  const current = await prisma.organizationEntitlement.findFirst({
    where: { id: entitlementId, organizationId },
    select: { id: true, status: true, startsAt: true, endsAt: true },
  });
  if (!current) return NextResponse.json({ error: 'Licence not found.' }, { status: 404 });

  const now = new Date();
  const action = parsed.data.action;
  if (current.status === 'REVOKED' || current.status === 'EXPIRED') {
    return NextResponse.json({ error: 'A revoked or expired licence cannot be reactivated. Create a new licence with the correct dates.' }, { status: 409 });
  }
  if (action === 'REACTIVATE' && current.endsAt && current.endsAt <= now) {
    return NextResponse.json({ error: 'This licence has passed its expiry date. Extend it through a new licence rather than reactivating an expired licence.' }, { status: 409 });
  }
  if (action === 'SUSPEND' && current.status === 'SUSPENDED') {
    return NextResponse.json({ error: 'This licence is already suspended.' }, { status: 409 });
  }
  if (action === 'REACTIVATE' && current.status !== 'SUSPENDED') {
    return NextResponse.json({ error: 'Only a suspended licence can be reactivated.' }, { status: 409 });
  }
  if (action === 'REVOKE' && current.status !== 'ACTIVE' && current.status !== 'SUSPENDED') {
    return NextResponse.json({ error: 'This licence cannot be revoked in its current state.' }, { status: 409 });
  }

  const nextStatus = action === 'SUSPEND' ? 'SUSPENDED' : action === 'REVOKE' ? 'REVOKED' : 'ACTIVE';
  const updated = await prisma.organizationEntitlement.update({
    where: { id: entitlementId },
    data: { status: nextStatus, revokedAt: action === 'REVOKE' ? now : null },
    select: { id: true, status: true, startsAt: true, endsAt: true },
  });
  const actionName = action === 'SUSPEND' ? 'LICENCE_SUSPENDED' : action === 'REACTIVATE' ? 'LICENCE_REACTIVATED' : 'LICENCE_REVOKED';
  await recordAuditEvent({
    actor: { id: session.user.id, email: session.user.email, role: session.user.role },
    action: actionName,
    entityType: 'organization_entitlement',
    entityId: entitlementId,
    summary: `Organisation licence ${action.toLowerCase()}d.`,
    metadata: { organizationId, previousStatus: current.status, newStatus: nextStatus },
  });
  return NextResponse.json({ success: true, entitlement: updated });
}

export async function DELETE(_request: Request, context: Context) {
  const { organizationId, entitlementId } = await context.params;
  const session = await getViewerSession();
  if (!session || session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Only the global AcroReader administrator can revoke commercial licences.' }, { status: 403 });
  }
  const current = await prisma.organizationEntitlement.findFirst({
    where: { id: entitlementId, organizationId, status: { in: ['ACTIVE', 'SUSPENDED'] } },
    select: { id: true, status: true },
  });
  if (!current) return NextResponse.json({ error: 'An active or suspended licence was not found.' }, { status: 404 });
  await prisma.organizationEntitlement.update({
    where: { id: entitlementId },
    data: { status: 'REVOKED', revokedAt: new Date() },
  });
  await recordAuditEvent({
    actor: { id: session.user.id, email: session.user.email, role: session.user.role },
    action: 'LICENCE_REVOKED', entityType: 'organization_entitlement', entityId: entitlementId,
    summary: 'Organisation licence revoked.', metadata: { organizationId, previousStatus: current.status, newStatus: 'REVOKED' },
  });
  return NextResponse.json({ success: true });
}
