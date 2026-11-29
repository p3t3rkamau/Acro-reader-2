import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '../../../../../auth';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

const updateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().trim().max(2000).optional().nullable(),
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().trim().max(2000).optional().nullable(),
  ownerUserId: z.string().min(1),
});

async function requireGlobalAdmin() {
  const session = await auth();
  return session?.user?.role === 'ADMIN';
}

export async function GET() {
  if (!await requireGlobalAdmin()) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  }

  const organizations = await prisma.organization.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      createdAt: true,
      _count: { select: { memberships: true, entitlements: true } },
    },
  });

  return NextResponse.json({ organizations });
}

export async function POST(request: Request) {
  if (!await requireGlobalAdmin()) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter an organisation name, URL slug and initial owner.' }, { status: 400 });
  }

  const { name, slug, description, ownerUserId } = parsed.data;

  try {
    const owner = await prisma.user.findFirst({
      where: { id: ownerUserId, status: 'ACTIVE', emailVerified: { not: null } },
      select: { id: true },
    });
    if (!owner) {
      return NextResponse.json({ error: 'The initial owner must be an active, verified user.' }, { status: 400 });
    }

    const organization = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: { name, slug, description: description || null },
        select: { id: true, name: true, slug: true, createdAt: true },
      });

      await tx.organizationMember.create({
        data: {
          organizationId: created.id,
          userId: owner.id,
          role: 'OWNER',
          status: 'ACTIVE',
        },
      });

      return created;
    });

    const actor = await auth();
    await recordAuditEvent({ actor: { id: actor?.user?.id, email: actor?.user?.email, role: actor?.user?.role }, action: 'ORGANIZATION_CREATED', entityType: 'organization', entityId: organization.id, summary: 'Organisation created with its initial owner.', metadata: { name: organization.name, slug: organization.slug, ownerUserId } });
    return NextResponse.json({ success: true, organization }, { status: 201 });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P2002') {
      return NextResponse.json({ error: 'An organisation with this slug already exists.' }, { status: 409 });
    }
    console.error('[AcroReader] Organisation creation failed:', error);
    return NextResponse.json({ error: 'Could not create the organisation.' }, { status: 500 });
  }
}


export async function PATCH(request: Request) {
  if (!await requireGlobalAdmin()) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  }

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'The organisation details are invalid.' }, { status: 400 });

  try {
    const organization = await prisma.organization.update({
      where: { id: parsed.data.id },
      data: {
        name: parsed.data.name,
        slug: parsed.data.slug,
        description: parsed.data.description || null,
      },
      select: { id: true, name: true, slug: true, description: true },
    });
    const actor = await auth();
    await recordAuditEvent({ actor: { id: actor?.user?.id, email: actor?.user?.email, role: actor?.user?.role }, action: 'ORGANIZATION_UPDATED', entityType: 'organization', entityId: organization.id, summary: 'Organisation details updated.', metadata: { name: organization.name, slug: organization.slug } });
    return NextResponse.json({ success: true, organization });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P2002') return NextResponse.json({ error: 'That organisation slug is already in use.' }, { status: 409 });
    if (code === 'P2025') return NextResponse.json({ error: 'Organisation not found.' }, { status: 404 });
    console.error('[AcroReader] Organisation update failed:', error);
    return NextResponse.json({ error: 'Could not update the organisation.' }, { status: 500 });
  }
}
