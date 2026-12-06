import { notFound, redirect } from 'next/navigation';
import AdminShell from '@/components/admin/AdminShell';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { getActiveOrganizationRole } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import OrganizationEditionManager from './OrganizationEditionManager';

type Props = { searchParams: Promise<{ organizationId?: string }> };

export default async function OrganizationEditionsPage({ searchParams }: Props) {
  const [{ organizationId }, session] = await Promise.all([searchParams, getViewerSession()]);
  if (!session?.user?.id) redirect('/login');
  if (!organizationId) notFound();

  const isGlobalAdmin = session.user.role === 'ADMIN';
  const role = isGlobalAdmin ? null : await getActiveOrganizationRole(organizationId, session.user.id);
  if (!isGlobalAdmin && !role) notFound();

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true },
  });
  if (!organization) notFound();

  const canEdit = isGlobalAdmin || role === 'OWNER' || role === 'ADMIN' || role === 'EDITOR';

  return (
    <AdminShell
      active="organizationEditions"
      eyebrow="TENANT DOCUMENT CONTROL"
      title="Custom document editions"
      description={`Manage organisation-specific manuals for ${organization.name}. Standard documents and other organisations remain untouched.`}
      email={session.user.email ?? undefined}
    >
      <OrganizationEditionManager
        organizationId={organization.id}
        organizationName={organization.name}
        canEdit={canEdit}
      />
    </AdminShell>
  );
}
