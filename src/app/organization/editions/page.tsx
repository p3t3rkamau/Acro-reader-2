import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { getActiveOrganizationRole } from '@/lib/permissions/organization-access';
import { prisma } from '@/lib/db/prisma';
import OrganizationEditionManager from './OrganizationEditionManager';
import styles from '../../admin/admin.module.scss';

type Props = { searchParams: Promise<{ organizationId?: string }> };

export default async function OrganizationEditionsPage({ searchParams }: Props) {
  const [{ organizationId }, session] = await Promise.all([searchParams, getViewerSession()]);
  const userId = session?.user?.id ?? '';
  if (!session || !userId) redirect('/login');
  if (!organizationId) notFound();

  const isGlobalAdmin = session.user.role === 'ADMIN';
  const role = isGlobalAdmin ? null : await getActiveOrganizationRole(organizationId, userId);
  if (!isGlobalAdmin && !role) notFound();

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true },
  });
  if (!organization) notFound();

  const canEdit = isGlobalAdmin || role === 'OWNER' || role === 'ADMIN' || role === 'EDITOR';

  return (
    <main className={styles.dashboard}>
      <header className={styles.dashboardHeader}>
        <Link href="/" className={styles.brand}>ACRO<span>READER</span></Link>
        <Link href={`/?organizationId=${encodeURIComponent(organization.id)}`} className={styles.back}>Back to organisation library</Link>
      </header>
      <div className={styles.dashboardMain}>
        <p className={styles.eyebrow}>TENANT DOCUMENT CONTROL</p>
        <h1>Custom document editions</h1>
        <p>Manage organisation-specific manuals for {organization.name}. Standard documents and other organisations remain untouched.</p>
        <OrganizationEditionManager
          organizationId={organization.id}
          organizationName={organization.name}
          canEdit={canEdit}
        />
      </div>
    </main>
  );
}
