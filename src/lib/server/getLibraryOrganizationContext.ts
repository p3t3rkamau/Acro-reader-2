import 'server-only';

import { getViewerSession } from '@/lib/auth/requireViewer';
import { prisma } from '@/lib/db/prisma';

export type LibraryOrganizationOption = { id: string; name: string; slug: string };

export async function getLibraryOrganizationContext(requestedOrganizationId?: string) {
  const session = await getViewerSession();
  const userId = session?.user?.id ?? '';
  if (!session || !userId) {
    return { organizations: [] as LibraryOrganizationOption[], selected: null as LibraryOrganizationOption | null };
  }

  const organizations = session.user.role === 'ADMIN'
    ? await prisma.organization.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true },
      })
    : (await prisma.organizationMember.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          user: { status: 'ACTIVE', emailVerified: { not: null } },
        },
        orderBy: { joinedAt: 'asc' },
        select: {
          organization: { select: { id: true, name: true, slug: true } },
        },
      })).map((membership) => membership.organization);

  const selected = requestedOrganizationId
    ? organizations.find((organization) => organization.id === requestedOrganizationId) ?? null
    : session.user.role !== 'ADMIN' && organizations.length === 1
      ? organizations[0]
      : null;

  return { organizations, selected };
}
