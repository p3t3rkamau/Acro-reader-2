import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { canManageLicensing } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';

export const runtime = 'nodejs';

type Context = { params: Promise<{ organizationId: string }> };

const createSchema = z.object({
  name: z.string().trim().max(160).optional(),
  variantIds: z.array(z.string().min(1)).max(100).default([]),
  startsAt: z.string().datetime().optional().nullable(),
  endsAt: z.string().datetime().optional().nullable(),
});

async function authorize(organizationId: string) {
  const session = await getViewerSession();
  if (!session || !session.user.id) return false;
  if (session.user.role === 'ADMIN') return true;
  return canManageLicensing(organizationId, session.user.id);
}

export async function GET(_request: Request, context: Context) {
  const { organizationId } = await context.params;
  if (!await authorize(organizationId)) {
    return NextResponse.json({ error: 'Organisation administrator access required.' }, { status: 403 });
  }

  const entitlements = await prisma.organizationEntitlement.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
    include: {
      variants: {
        include: {
          variant: {
            select: {
              id: true,
              name: true,
              model: { select: { name: true, manufacturer: { select: { name: true } } } },
            },
          },
        },
      },
      documentGrants: {
        include: { document: { select: { id: true, title: true, referenceNumber: true } } },
      },
    },
  });

  const coveredDocuments = await Promise.all(entitlements.map(async (entitlement) => {
    const variantIds = entitlement.variants.map((item) => item.variant.id);
    const explicitIds = entitlement.documentGrants.map((item) => item.document.id);
    const documents = await prisma.document.findMany({
      where: {
        archivedAt: null,
        revisions: { some: { status: 'PUBLISHED' } },
        OR: [
          ...(variantIds.length ? [{ variants: { some: { variantId: { in: variantIds } } } }] : []),
          ...(explicitIds.length ? [{ id: { in: explicitIds } }] : []),
        ],
      },
      select: {
        id: true, title: true, referenceNumber: true, isRestricted: true,
        variants: { select: { variantId: true, variant: { select: { name: true } } } },
      },
      orderBy: { title: 'asc' },
    });
    return [entitlement.id, documents.map((document) => ({
      id: document.id,
      title: document.title,
      referenceNumber: document.referenceNumber,
      coveredByAircraft: !document.isRestricted && document.variants.some((item) => variantIds.includes(item.variantId)),
      explicitException: explicitIds.includes(document.id),
    }))] as const;
  }));
  return NextResponse.json({ entitlements, coveredDocuments: Object.fromEntries(coveredDocuments) });
}

export async function POST(request: Request, context: Context) {
  const { organizationId } = await context.params;
  const session = await getViewerSession();
  if (!session || session.user.role !== 'ADMIN') return NextResponse.json({ error: 'Only the global AcroReader administrator can create commercial licences.' }, { status: 403 });

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'The licence details are invalid.' }, { status: 400 });
  }

  const startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : null;
  const endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : null;
  if (startsAt && endsAt && endsAt <= startsAt) {
    return NextResponse.json({ error: 'The licence end date must be after its start date.' }, { status: 400 });
  }

  const uniqueVariantIds = [...new Set(parsed.data.variantIds)];
  if (uniqueVariantIds.length !== parsed.data.variantIds.length) {
    return NextResponse.json({ error: 'Remove duplicate aircraft variants.' }, { status: 400 });
  }

  const variants = uniqueVariantIds.length
    ? await prisma.aircraftVariant.findMany({
        where: {
          id: { in: uniqueVariantIds },
          isActive: true,
          model: { isActive: true, manufacturer: { isActive: true } },
        },
        select: { id: true },
      })
    : [];

  if (variants.length !== uniqueVariantIds.length) {
    return NextResponse.json({ error: 'One or more aircraft variants are unavailable.' }, { status: 400 });
  }

  try {
    const entitlement = await prisma.organizationEntitlement.create({
      data: {
        organizationId,
        status: 'ACTIVE',
        startsAt,
        endsAt,
        variants: uniqueVariantIds.length
          ? { create: uniqueVariantIds.map((variantId) => ({ variantId })) }
          : undefined,
      },
      include: {
        variants: { include: { variant: { select: { id: true, name: true } } } },
      },
    });

    const actor = await getViewerSession();
    await recordAuditEvent({ actor: { id: actor?.user.id, email: actor?.user.email, role: actor?.user.role }, action: 'LICENCE_CREATED', entityType: 'organization_entitlement', entityId: entitlement.id, summary: 'Aircraft or document licence created.', metadata: { organizationId, variantCount: uniqueVariantIds.length, startsAt: startsAt?.toISOString() ?? null, endsAt: endsAt?.toISOString() ?? null } });

    return NextResponse.json({ success: true, entitlement }, { status: 201 });
  } catch (error) {
    console.error('[AcroReader] Licence creation failed:', error);
    return NextResponse.json({ error: 'Could not create this licence.' }, { status: 500 });
  }
}
