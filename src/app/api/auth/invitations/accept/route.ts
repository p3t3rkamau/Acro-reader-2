import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { hashOneTimeToken } from '@/lib/auth/tokens';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

const schema = z.object({ token: z.string().min(32).max(128) });

export async function POST(request: Request) {
  const session = await getViewerSession();
  if (!session || session.user.role !== 'VIEWER' || !session.user.id) {
    return NextResponse.json({ error: 'Sign in with a verified account to accept this invitation.' }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The invitation link is invalid.' }, { status: 400 });

  const tokenHash = hashOneTimeToken(parsed.data.token);
  const now = new Date();

  try {
    const accepted = await prisma.$transaction(async (tx) => {
      const invitation = await tx.organizationInvitation.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          organizationId: true,
          email: true,
          role: true,
          expiresAt: true,
          acceptedAt: true,
          revokedAt: true,
        },
      });

      if (
        !invitation ||
        invitation.acceptedAt ||
        invitation.revokedAt ||
        invitation.expiresAt <= now ||
        invitation.email.toLowerCase() !== session.user.email?.toLowerCase()
      ) return false;

      const user = await tx.user.findFirst({
        where: {
          id: session.user.id,
          status: 'ACTIVE',
          emailVerified: { not: null },
        },
        select: { id: true },
      });
      if (!user) return false;

      const consumed = await tx.organizationInvitation.updateMany({
        where: {
          id: invitation.id,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { acceptedAt: now },
      });
      if (consumed.count !== 1) return false;

      const existing = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: invitation.organizationId,
            userId: user.id,
          },
        },
        select: { id: true, status: true },
      });

      if (existing?.status === 'ACTIVE') return false;

      if (existing) {
        await tx.organizationMember.update({
          where: { id: existing.id },
          data: { role: invitation.role, status: 'ACTIVE', joinedAt: now },
        });
      } else {
        await tx.organizationMember.create({
          data: {
            organizationId: invitation.organizationId,
            userId: user.id,
            role: invitation.role,
            status: 'ACTIVE',
          },
        });
      }

      return { invitationId: invitation.id, organizationId: invitation.organizationId, role: invitation.role };
    });

    if (!accepted) {
      return NextResponse.json({
        error: 'This invitation is expired, revoked, already used, or belongs to another email address.',
      }, { status: 400 });
    }

    await recordAuditEvent({ actor: { id: session.user.id, email: session.user.email, role: session.user.role }, action: 'INVITATION_ACCEPTED', entityType: 'organization_invitation', entityId: accepted.invitationId, summary: 'Verified user accepted an organisation invitation.', metadata: { organizationId: accepted.organizationId, role: accepted.role } });
    return NextResponse.json({ success: true, message: 'You have joined the organisation.' });
  } catch (error) {
    console.error('[AcroReader] Invitation acceptance failed:', error);
    return NextResponse.json({ error: 'Could not accept this invitation right now.' }, { status: 500 });
  }
}
