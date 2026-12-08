import 'server-only';

import { prisma } from '@/lib/db/prisma';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export type DashboardData = {
  organisations: number;
  licences: { active: number; expiring: number; suspended: number };
  documents: { total: number; published: number; drafts: number };
  invitationsPending: number;
  viewers: { active: number; suspended: number };
  expiringLicences: Array<{ id: string; organisationId: string; organisationName: string; coverage: string; endsAt: string }>;
  draftRevisions: Array<{ id: string; documentTitle: string; revision: string; createdAt: string }>;
  recentActivity: Array<{ id: string; createdAt: string; actorEmail: string | null; action: string; summary: string }>;
};

/**
 * Read-only summary of existing data. Licence states use the same rules as the licence
 * oversight screen: ACTIVE status, started, and not past its end date.
 */
export async function getDashboardData(): Promise<DashboardData> {
  const now = new Date();
  const soon = new Date(now.getTime() + THIRTY_DAYS_MS);
  const expiringWhere = { status: 'ACTIVE' as const, endsAt: { gt: now, lte: soon } };
  const draftWhere = { status: 'DRAFT' as const, document: { archivedAt: null } };

  const [
    organisations, activeLicences, expiringLicenceCount, suspendedLicences,
    totalDocuments, publishedDocuments, draftCount, invitationsPending,
    activeViewers, suspendedViewers, expiringRows, draftRows, auditRows,
  ] = await Promise.all([
    prisma.organization.count(),
    prisma.organizationEntitlement.count({
      where: { status: 'ACTIVE', AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
    }),
    prisma.organizationEntitlement.count({ where: expiringWhere }),
    prisma.organizationEntitlement.count({ where: { status: 'SUSPENDED' } }),
    prisma.document.count({ where: { archivedAt: null } }),
    prisma.document.count({ where: { archivedAt: null, revisions: { some: { status: 'PUBLISHED' } } } }),
    prisma.documentRevision.count({ where: draftWhere }),
    prisma.organizationInvitation.count({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } } }),
    prisma.user.count({ where: { status: 'ACTIVE' } }),
    prisma.user.count({ where: { status: 'SUSPENDED' } }),
    prisma.organizationEntitlement.findMany({
      where: expiringWhere,
      orderBy: { endsAt: 'asc' },
      take: 5,
      select: { id: true, endsAt: true, organization: { select: { id: true, name: true } }, variants: { select: { variant: { select: { name: true } } } } },
    }),
    prisma.documentRevision.findMany({
      where: draftWhere,
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, revision: true, createdAt: true, document: { select: { title: true } } },
    }),
    prisma.auditEvent.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 6,
      select: { id: true, createdAt: true, actorEmail: true, action: true, summary: true },
    }),
  ]);

  return {
    organisations,
    licences: { active: activeLicences, expiring: expiringLicenceCount, suspended: suspendedLicences },
    documents: { total: totalDocuments, published: publishedDocuments, drafts: draftCount },
    invitationsPending,
    viewers: { active: activeViewers, suspended: suspendedViewers },
    expiringLicences: expiringRows.map((row) => ({
      id: row.id,
      organisationId: row.organization.id,
      organisationName: row.organization.name,
      coverage: row.variants.map((item) => item.variant.name).join(', ') || 'Document-only licence',
      endsAt: (row.endsAt as Date).toISOString(),
    })),
    draftRevisions: draftRows.map((row) => ({ id: row.id, documentTitle: row.document.title, revision: row.revision, createdAt: row.createdAt.toISOString() })),
    recentActivity: auditRows.map((row) => ({ id: row.id, createdAt: row.createdAt.toISOString(), actorEmail: row.actorEmail, action: row.action, summary: row.summary })),
  };
}
