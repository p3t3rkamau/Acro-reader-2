import { NextResponse } from 'next/server';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { prisma } from '@/lib/db/prisma';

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

export async function GET(_request: Request, context: Context) {
  const session = await getViewerSession();
  if (!session || session.user.role !== 'VIEWER' || !session.user.id) {
    return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  }

  const { organizationId } = await context.params;
  const membership = await canManageInvitations(organizationId, session.user.id);
  if (!membership) return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });

  const invitations = await prisma.organizationInvitation.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ invitations });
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

  return NextResponse.json({ success: true });
}
