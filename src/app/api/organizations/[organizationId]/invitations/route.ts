import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { enforceAuthRateLimit } from '@/lib/auth/rate-limit';
import { createOneTimeToken } from '@/lib/auth/tokens';
import { prisma } from '@/lib/db/prisma';
import { assertEmailConfigured, sendOrganizationInvitationEmail } from '@/lib/email/send-email';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

const schema = z.object({
  email: z.string().trim().email().max(320),
  role: z.enum(['ADMIN', 'EDITOR', 'VIEWER']),
});

type Context = { params: Promise<{ organizationId: string }> };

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

export async function POST(request: Request, context: Context) {
  const session = await getViewerSession();
  if (!session) return NextResponse.json({ error: 'Sign in with an active account first.' }, { status: 401 });

  const { organizationId } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email and organisation role.' }, { status: 400 });

  const email = parsed.data.email.toLowerCase();
  try {
    if (session.user.role !== 'VIEWER' || !session.user.id) {
      return NextResponse.json({ error: 'An organisation member account is required to invite users.' }, { status: 403 });
    }
    const membership = await canManageInvitations(organizationId, session.user.id);
    if (!membership) {
      return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
    }

    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true },
    });
    if (!organization) return NextResponse.json({ error: 'Organisation not found.' }, { status: 404 });

    const rate = await enforceAuthRateLimit(request, `invite:${organizationId}`, email, {
      ipLimit: 20,
      emailLimit: 5,
      windowMs: 60 * 60 * 1000,
    });
    if (!rate.allowed) return NextResponse.json({ error: 'Too many invitations. Try again later.' }, { status: 429 });

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      const existingMembership = await prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: existingUser.id } },
        select: { status: true },
      });
      if (existingMembership?.status === 'ACTIVE') {
        return NextResponse.json({ error: 'This user is already an active member of the organisation.' }, { status: 409 });
      }
    }

    assertEmailConfigured();
    const token = createOneTimeToken(7 * 24 * 60);
    const inviterName = session.user.name ?? null;

    const invitation = await prisma.$transaction(async (tx) => {
      await tx.organizationInvitation.updateMany({
        where: {
          organizationId,
          email,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      return tx.organizationInvitation.create({
        data: {
          organizationId,
          email,
          role: parsed.data.role,
          tokenHash: token.tokenHash,
          invitedById: session.user.id,
          expiresAt: token.expiresAt,
        },
      });
    });

    await sendOrganizationInvitationEmail(
      email,
      organization.name,
      parsed.data.role,
      inviterName,
      token.token,
    );
    await recordAuditEvent({ actor: { id: session.user.id, email: session.user.email, role: session.user.role }, action: 'INVITATION_CREATED', entityType: 'organization_invitation', entityId: invitation.id, summary: 'Organisation invitation created and email sent.', metadata: { organizationId, invitedEmail: email, invitedRole: parsed.data.role } });

    return NextResponse.json({ success: true, message: 'Invitation email sent.' }, { status: 201 });
  } catch (error) {
    console.error('[AcroReader] Organisation invitation failed:', error);
    return NextResponse.json({ error: 'Could not send the invitation right now.' }, { status: 503 });
  }
}
