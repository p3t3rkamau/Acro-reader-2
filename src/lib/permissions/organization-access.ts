import 'server-only';

import { prisma } from '@/lib/db/prisma';
import type { OrganizationRole } from '@/generated/prisma/client';

export async function getActiveOrganizationRole(
  organizationId: string,
  userId: string,
): Promise<OrganizationRole | null> {
  const membership = await prisma.organizationMember.findFirst({
    where: {
      organizationId,
      userId,
      status: 'ACTIVE',
      user: { status: 'ACTIVE', emailVerified: { not: null } },
    },
    select: { role: true },
  });

  return membership?.role ?? null;
}

export async function canManageOrganization(
  organizationId: string,
  userId: string,
): Promise<boolean> {
  const role = await getActiveOrganizationRole(organizationId, userId);
  return role === 'OWNER' || role === 'ADMIN';
}

export async function canManageLicensing(
  organizationId: string,
  userId: string,
): Promise<boolean> {
  return canManageOrganization(organizationId, userId);
}


/** Editors can work with organisation document content; viewers are read-only. */
export async function canEditOrganizationDocuments(
  organizationId: string,
  userId: string,
): Promise<boolean> {
  const role = await getActiveOrganizationRole(organizationId, userId);
  return role === 'OWNER' || role === 'ADMIN' || role === 'EDITOR';
}

/** Only owners and admins can manage members, roles, invitations or licences. */
export async function canManageOrganizationAccess(
  organizationId: string,
  userId: string,
): Promise<boolean> {
  return canManageOrganization(organizationId, userId);
}
