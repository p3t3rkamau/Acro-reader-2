import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { enforceAuthRateLimit } from '@/lib/auth/rate-limit';
import { createOneTimeToken } from '@/lib/auth/tokens';
import { prisma } from '@/lib/db/prisma';
import { assertEmailConfigured, sendOrganizationInvitationEmail } from '@/lib/email/send-email';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';
const schema = z.object({ email: z.string().trim().email().max(320), role: z.enum(['ADMIN', 'EDITOR', 'VIEWER']) });
type Context = { params: Promise<{ organizationId: string }> };

async function canManageInvitations(organizationId: string, userId: string) {
  return prisma.organizationMember.findFirst({ where: { organizationId, userId, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } }, select: { id: true } });
}

export async function GET(_request: Request, context: Context) {
  const session = await getViewerSession();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  const { organizationId } = await context.params;
  if (session.user.role !== 'ADMIN' && !(await canManageInvitations(organizationId, session.user.id))) return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  const invitations = await prisma.organizationInvitation.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, select: { id: true, email: true, role: true, expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true } });
  return NextResponse.json({ invitations });
}

export async function POST(request: Request, context: Context) {
  const session = await getViewerSession();
  if (!session?.user?.id) return NextResponse.json({ error: 'Sign in with an active account first.' }, { status: 401 });
  const { organizationId } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email and organisation role.' }, { status: 400 });
  const globalAdmin = session.user.role === 'ADMIN';
  const email = parsed.data.email.toLowerCase();
  try {
    if (globalAdmin) {
      if (parsed.data.role === 'OWNER') return NextResponse.json({ error: 'Use the first-owner invitation flow when creating an organisation.' }, { status: 400 });
    } else {
      if (session.user.role !== 'VIEWER' || !(await canManageInvitations(organizationId, session.user.id))) return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
    }
    const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
    if (!organization) return NextResponse.json({ error: 'Organisation not found.' }, { status: 404 });
    const rate = await enforceAuthRateLimit(request, `invite:${organizationId}`, email, { ipLimit: 20, emailLimit: 5, windowMs: 3600000 });
    if (!rate.allowed) return NextResponse.json({ error: 'Too many invitations. Try again later.' }, { status: 429 });
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      const membership = await prisma.organizationMember.findUnique({ where: { organizationId_userId: { organizationId, userId: existing.id } }, select: { status: true } });
      if (membership?.status === 'ACTIVE') return NextResponse.json({ error: 'This user is already an active member of the organisation.' }, { status: 409 });
    }
    assertEmailConfigured();
    const token = createOneTimeToken(7 * 24 * 60);
    await prisma.$transaction(async tx => {
      await tx.organizationInvitation.updateMany({ where: { organizationId, email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.organizationInvitation.create({ data: { organizationId, email, role: parsed.data.role, tokenHash: token.tokenHash, invitedById: globalAdmin ? null : session.user.id, invitedByAdminEmail: globalAdmin ? session.user.email ?? null : null, expiresAt: token.expiresAt } });
    });
    await sendOrganizationInvitationEmail(email, organization.name, parsed.data.role, session.user.name ?? session.user.email ?? null, token.token);
    await recordAuditEvent({ actor: { id: session.user.id, email: session.user.email, role: session.user.role }, action: 'ORGANIZATION_INVITATION_SENT', entityType: 'organization_invitation', summary: 'Organisation invitation sent.', metadata: { organizationId, email, role: parsed.data.role } });
    return NextResponse.json({ success: true, message: 'Invitation email sent.' }, { status: 201 });
  } catch (error) {
    console.error('[AcroReader] Organisation invitation failed:', error);
    return NextResponse.json({ error: 'Could not send the invitation right now.' }, { status: 503 });
  }
}