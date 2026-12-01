import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '../../../../../auth';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';
import { createOneTimeToken } from '@/lib/auth/tokens';
import { assertEmailConfigured, sendOrganizationInvitationEmail } from '@/lib/email/send-email';
import { enforceAuthRateLimit } from '@/lib/auth/rate-limit';
export const runtime = 'nodejs';
const updateSchema = z.object({ id: z.string().min(1), name: z.string().trim().min(2).max(160), slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), description: z.string().trim().max(2000).optional().nullable() });
const createSchema = z.object({ name: z.string().trim().min(2).max(160), slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), description: z.string().trim().max(2000).optional().nullable(), ownerUserId: z.string().min(1).optional(), ownerEmail: z.string().trim().email().max(320).optional() }).refine(v => Boolean(v.ownerUserId) !== Boolean(v.ownerEmail));
async function requireGlobalAdmin() { const session = await auth(); return session?.user?.role === 'ADMIN'; }
export async function GET() { if (!await requireGlobalAdmin()) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 }); const organizations = await prisma.organization.findMany({ orderBy: { createdAt: 'desc' }, select: { id: true, name: true, slug: true, description: true, createdAt: true, _count: { select: { memberships: true, entitlements: true } } } }); return NextResponse.json({ organizations }); }
export async function POST(request: Request) {
  const actor = await auth(); if (actor?.user?.role !== 'ADMIN') return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: 'Enter an organisation name, URL slug and exactly one initial owner option.' }, { status: 400 });
  const { name, slug, description, ownerUserId, ownerEmail } = parsed.data; const email = ownerEmail?.toLowerCase(); let token: ReturnType<typeof createOneTimeToken> | null = null;
  try {
    const owner = ownerUserId ? await prisma.user.findFirst({ where: { id: ownerUserId, status: 'ACTIVE', emailVerified: { not: null } }, select: { id: true } }) : null;
    if (ownerUserId && !owner) return NextResponse.json({ error: 'The initial owner must be an active, verified user.' }, { status: 400 });
    if (email) { const rate = await enforceAuthRateLimit(request, 'global-owner-invite', email, { ipLimit: 20, emailLimit: 5, windowMs: 3600000 }); if (!rate.allowed) return NextResponse.json({ error: 'Too many invitations. Try again later.' }, { status: 429 }); assertEmailConfigured(); token = createOneTimeToken(7 * 24 * 60); }
    const organization = await prisma.$transaction(async tx => {
      const created = await tx.organization.create({ data: { name, slug, description: description || null }, select: { id: true, name: true, slug: true, createdAt: true } });
      if (owner) await tx.organizationMember.create({ data: { organizationId: created.id, userId: owner.id, role: 'OWNER', status: 'ACTIVE' } });
      if (email && token) await tx.organizationInvitation.create({ data: { organizationId: created.id, email, role: 'OWNER', tokenHash: token.tokenHash, invitedById: null, invitedByAdminEmail: actor.user.email ?? null, expiresAt: token.expiresAt } });
      return created;
    });
    if (email && token) await sendOrganizationInvitationEmail(email, organization.name, 'OWNER', actor.user.name ?? actor.user.email ?? 'AcroReader administrator', token.token);
    await recordAuditEvent({ actor: { id: actor.user.id, email: actor.user.email, role: actor.user.role }, action: 'ORGANIZATION_CREATED', entityType: 'organization', entityId: organization.id, summary: owner ? 'Organisation created with an existing initial owner.' : 'Organisation created and first-owner invitation issued.', metadata: { name, slug, ownerUserId: owner?.id ?? null, ownerEmail: email ?? null } });
    return NextResponse.json({ success: true, organization, invitationSent: Boolean(email) }, { status: 201 });
  } catch (error) { const code = (error as { code?: string })?.code; if (code === 'P2002') return NextResponse.json({ error: 'An organisation with this slug already exists.' }, { status: 409 }); console.error('[AcroReader] Organisation creation failed:', error); return NextResponse.json({ error: 'Could not create the organisation. Check email configuration and try again.' }, { status: 500 }); }
}
export async function PATCH(request: Request) {
  if (!await requireGlobalAdmin()) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: 'The organisation details are invalid.' }, { status: 400 });
  try {
    const organization = await prisma.organization.update({ where: { id: parsed.data.id }, data: { name: parsed.data.name, slug: parsed.data.slug, description: parsed.data.description || null }, select: { id: true, name: true, slug: true, description: true } });
    const actor = await auth(); await recordAuditEvent({ actor: { id: actor?.user?.id, email: actor?.user?.email, role: actor?.user?.role }, action: 'ORGANIZATION_UPDATED', entityType: 'organization', entityId: organization.id, summary: 'Organisation details updated.', metadata: { name: organization.name, slug: organization.slug } }); return NextResponse.json({ success: true, organization });
  } catch (error) { const code = (error as { code?: string })?.code; if (code === 'P2002') return NextResponse.json({ error: 'That organisation slug is already in use.' }, { status: 409 }); if (code === 'P2025') return NextResponse.json({ error: 'Organisation not found.' }, { status: 404 }); console.error('[AcroReader] Organisation update failed:', error); return NextResponse.json({ error: 'Could not update the organisation.' }, { status: 500 }); }
}