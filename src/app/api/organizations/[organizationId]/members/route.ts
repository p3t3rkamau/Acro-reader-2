import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canManageOrganization } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

type Context = { params: Promise<{ organizationId: string }> };

const updateSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(['OWNER', 'ADMIN', 'EDITOR', 'VIEWER']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'REVOKED']).optional(),
}).refine((value) => value.role !== undefined || value.status !== undefined);

async function authorize(organizationId: string) {
  const session = await getViewerSession();
  if (!session || !session.user.id) return { session: null, allowed: false };
  if (session.user.role === 'ADMIN') return { session, allowed: true };
  return {
    session,
    allowed: await canManageOrganization(organizationId, session.user.id),
  };
}

export async function GET(_request: Request, context: Context) {
  const { organizationId } = await context.params;
  const access = await authorize(organizationId);
  if (!access.allowed) return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });

  const members = await prisma.organizationMember.findMany({
    where: { organizationId },
    orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    select: {
      id: true,
      userId: true,
      role: true,
      status: true,
      joinedAt: true,
      updatedAt: true,
      user: { select: { name: true, email: true, status: true, emailVerified: true } },
    },
  });

  return NextResponse.json({ members });
}

export async function POST(request: Request, context: Context) {
  const { organizationId } = await context.params;
  const access = await authorize(organizationId);
  if (!access.allowed || !access.session?.user.id) return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  const parsed = z.object({ userId: z.string().min(1), role: z.enum(['ADMIN', 'EDITOR', 'VIEWER']).default('VIEWER') }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Select an existing user and a valid organisation role.' }, { status: 400 });
  const globalAdmin = access.session.user.role === 'ADMIN';
  const actorRole = globalAdmin ? 'OWNER' : await prisma.organizationMember.findFirst({ where: { organizationId, userId: access.session.user.id, status: 'ACTIVE' }, select: { role: true } }).then(x => x?.role ?? null);
  if (!globalAdmin && actorRole !== 'OWNER' && actorRole !== 'ADMIN') return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  const user = await prisma.user.findFirst({ where: { id: parsed.data.userId, status: 'ACTIVE', emailVerified: { not: null } }, select: { id: true, email: true } });
  if (!user) return NextResponse.json({ error: 'Choose an active user with a verified email address.' }, { status: 400 });
  try {
    const membership = await prisma.$transaction(async tx => {
      const existing = await tx.organizationMember.findUnique({ where: { organizationId_userId: { organizationId, userId: user.id } }, select: { id: true, status: true } });
      if (existing?.status === 'ACTIVE') throw new Error('ALREADY_MEMBER');
      if (existing) return tx.organizationMember.update({ where: { id: existing.id }, data: { role: parsed.data.role, status: 'ACTIVE', joinedAt: new Date() }, select: { id: true, userId: true, role: true, status: true } });
      return tx.organizationMember.create({ data: { organizationId, userId: user.id, role: parsed.data.role, status: 'ACTIVE' }, select: { id: true, userId: true, role: true, status: true } });
    });
    await recordAuditEvent({ actor: { id: access.session.user.id, email: access.session.user.email, role: access.session.user.role }, action: 'MEMBERSHIP_CREATED', entityType: 'organization_membership', entityId: membership.id, summary: 'Existing verified user added directly to an organisation.', metadata: { organizationId, targetUserId: user.id, targetEmail: user.email, role: membership.role } });
    return NextResponse.json({ success: true, membership }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'ALREADY_MEMBER') return NextResponse.json({ error: 'This user is already an active member of the organisation.' }, { status: 409 });
    console.error('[AcroReader] Direct organisation membership assignment failed:', error);
    return NextResponse.json({ error: 'Could not add this user to the organisation.' }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: Context) {
  const { organizationId } = await context.params;
  const access = await authorize(organizationId);
  if (!access.allowed || !access.session?.user.id) {
    return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The membership update is invalid.' }, { status: 400 });

  const actorIsGlobalAdmin = access.session.user.role === 'ADMIN';
  const actorRole = actorIsGlobalAdmin
    ? 'OWNER'
    : await prisma.organizationMember.findFirst({
        where: { organizationId, userId: access.session.user.id, status: 'ACTIVE' },
        select: { role: true },
      }).then((member) => member?.role ?? null);

  const target = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: parsed.data.userId } },
    select: { id: true, userId: true, role: true, status: true },
  });
  if (!target) return NextResponse.json({ error: 'Membership not found.' }, { status: 404 });

  if (!actorIsGlobalAdmin) {
    if (parsed.data.role === 'OWNER' && actorRole !== 'OWNER') {
      return NextResponse.json({ error: 'Only an organisation owner can assign the OWNER role.' }, { status: 403 });
    }
    if (target.role === 'OWNER' && actorRole !== 'OWNER') {
      return NextResponse.json({ error: 'Only an organisation owner can change another owner.' }, { status: 403 });
    }
    if (parsed.data.role === 'OWNER' && target.userId === access.session.user.id) {
      return NextResponse.json({ error: 'You are already an owner.' }, { status: 409 });
    }
  }

  const removesOwner = target.role === 'OWNER' &&
    (parsed.data.role !== undefined && parsed.data.role !== 'OWNER' ||
     parsed.data.status !== undefined && parsed.data.status !== 'ACTIVE');

  if (removesOwner) {
    const activeOwners = await prisma.organizationMember.count({
      where: { organizationId, role: 'OWNER', status: 'ACTIVE' },
    });
    if (activeOwners <= 1) {
      return NextResponse.json({ error: 'An organisation must always have at least one active owner.' }, { status: 409 });
    }
  }

  const updated = await prisma.organizationMember.update({
    where: { id: target.id },
    data: {
      ...(parsed.data.role ? { role: parsed.data.role } : {}),
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
    },
    select: { userId: true, role: true, status: true },
  });

  await recordAuditEvent({ actor: { id: access.session.user.id, email: access.session.user.email, role: access.session.user.role }, action: 'MEMBERSHIP_UPDATED', entityType: 'organization_membership', entityId: target.id, summary: 'Organisation membership role or status changed.', metadata: { organizationId, targetUserId: target.userId, previousRole: target.role, previousStatus: target.status, newRole: updated.role, newStatus: updated.status } });

  return NextResponse.json({ success: true, membership: updated });
}
