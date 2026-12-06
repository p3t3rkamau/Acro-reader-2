import 'server-only';

import { prisma } from '@/lib/db/prisma';

/**
 * A viewer may open a document when at least one active organisation
 * membership has an in-date entitlement covering one of the document's
 * aircraft variants OR an explicit document grant.
 *
 * An aircraft entitlement therefore covers every document linked to that
 * variant. Direct document grants are additive exceptions.
 */
export async function canUserAccessDocument(userId: string, documentId: string, organizationId?: string): Promise<boolean> {
  const now = new Date();

  const [user, document, memberships] = await Promise.all([
    prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE', emailVerified: { not: null } },
      select: { id: true },
    }),
    prisma.document.findFirst({
      where: { id: documentId, archivedAt: null },
      select: {
        id: true,
        isRestricted: true,
        variants: { select: { variantId: true } },
        revisions: {
          where: { status: 'PUBLISHED' },
          select: { id: true },
          take: 1,
        },
      },
    }),
    prisma.organizationMember.findMany({
      where: { userId, status: 'ACTIVE', ...(organizationId ? { organizationId } : {}) },
      select: { organizationId: true },
    }),
  ]);

  if (!user || !document || document.revisions.length === 0 || memberships.length === 0) {
    return false;
  }

  const organizationIds = memberships.map((membership) => membership.organizationId);
  const variantIds = document.variants.map((variant) => variant.variantId);

  const entitlement = await prisma.organizationEntitlement.findFirst({
    where: {
      organizationId: { in: organizationIds },
      status: 'ACTIVE',
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
      OR: [
        ...(!document.isRestricted && variantIds.length > 0
          ? [{ variants: { some: { variantId: { in: variantIds } } } }]
          : []),
        { documentGrants: { some: { documentId } } },
      ],
    },
    select: { id: true },
  });

  return Boolean(entitlement);
}


/**
 * Batch entitlement resolver for catalogue pages. It avoids checking every
 * document with a separate set of Prisma queries.
 */
export async function getAccessibleDocumentIdsForOrganization(
  userId: string,
  organizationId: string,
  documentIds: string[],
): Promise<Set<string>> {
  if (documentIds.length === 0) return new Set();

  const now = new Date();
  const [user, membership, entitlements] = await Promise.all([
    prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE', emailVerified: { not: null } },
      select: { id: true },
    }),
    prisma.organizationMember.findFirst({
      where: { userId, organizationId, status: 'ACTIVE' },
      select: { id: true },
    }),
    prisma.organizationEntitlement.findMany({
      where: {
        organizationId,
        status: 'ACTIVE',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      select: {
        variants: { select: { variantId: true } },
        documentGrants: { select: { documentId: true } },
      },
    }),
  ]);

  if (!user || !membership || entitlements.length === 0) return new Set();

  const variantIds = new Set(entitlements.flatMap((item) => item.variants.map((variant) => variant.variantId)));
  const explicitDocumentIds = new Set(entitlements.flatMap((item) => item.documentGrants.map((grant) => grant.documentId)));

  const documents = await prisma.document.findMany({
    where: {
      id: { in: documentIds },
      archivedAt: null,
      revisions: { some: { status: 'PUBLISHED' } },
    },
    select: {
      id: true,
      isRestricted: true,
      variants: { select: { variantId: true } },
    },
  });

  return new Set(documents
    .filter((document) =>
      explicitDocumentIds.has(document.id) ||
      (!document.isRestricted && document.variants.some((variant) => variantIds.has(variant.variantId))),
    )
    .map((document) => document.id));
}
