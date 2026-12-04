import { NextResponse } from 'next/server';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

type Context = {
  params: Promise<{ organizationId: string; invitationId: string }>;
};

async function canManageInvitations(organizationId: string, userId: string) {
  return prisma.organizationMember.findFirst({
    where: {
      organizationId,
      userId,
      status: 'ACTIVE',
      role: { in: ['OWNER', 'ADMIN'] },
    },
    select: { id: true },
  });
}

export async function DELETE(_request: Request, context: Context) {
  const session = await getViewerSession();
  if (!session || session.user.role !== 'VIEWER' || !session.user.id) {
    return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  }

  const { organizationId, invitationId } = await context.params;
  const membership = await canManageInvitations(organizationId, session.user.id);
  if (!membership) return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });

  const result = await prisma.organizationInvitation.updateMany({
    where: {
      id: invitationId,
      organizationId,
      acceptedAt: null,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });

  if (result.count !== 1) {
    return NextResponse.json({ error: 'The pending invitation was not found.' }, { status: 404 });
  }

  await recordAuditEvent({ actor: { id: session.user.id, email: session.user.email, role: session.user.role }, action: 'INVITATION_REVOKED', entityType: 'organization_invitation', entityId: invitationId, summary: 'Pending organisation invitation revoked.', metadata: { organizationId } });
  return NextResponse.json({ success: true });
}
