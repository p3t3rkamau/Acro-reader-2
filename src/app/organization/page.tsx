import { redirect } from 'next/navigation';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { prisma } from '@/lib/db/prisma';
import OrganizationWorkspace from './OrganizationWorkspace';
import styles from '../admin/admin.module.scss';

type WorkspaceOrganization = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  role: 'OWNER' | 'ADMIN';
  _count: { memberships: number; entitlements: number };
};

export default async function OrganizationWorkspacePage() {
  const session = await getViewerSession();
  if (!session?.user?.id || session.user.role !== 'VIEWER') redirect('/login');

  const memberships = await prisma.organizationMember.findMany({
    where: {
      userId: session.user.id,
      status: 'ACTIVE',
      role: { in: ['OWNER', 'ADMIN'] },
      user: { status: 'ACTIVE', emailVerified: { not: null } },
    },
    orderBy: { joinedAt: 'asc' },
    select: {
      role: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          _count: { select: { memberships: true, entitlements: true } },
        },
      },
    },
  });

  // Prisma retains the full OrganizationRole enum in its inferred result type.
  // Narrow explicitly before passing the records to the OWNER/ADMIN-only workspace.
  const organizations: WorkspaceOrganization[] = memberships.flatMap(
    ({ role, organization }) =>
      role === 'OWNER' || role === 'ADMIN'
        ? [{ ...organization, role }]
        : [],
  );

  return (
    <main className={styles.dashboard}>
      <header className={styles.dashboardHeader}>
        <a href="/" className={styles.brand}>ACRO<span>READER</span></a>
        <a href="/" className={styles.back}>Back to document library</a>
      </header>
      <div className={styles.dashboardMain}>
        <p className={styles.eyebrow}>ORGANISATION MANAGEMENT</p>
        <h1>Organisation workspace</h1>
        <p>Manage members and invitations for organisations where you are an OWNER or ADMIN.</p>
        <OrganizationWorkspace organizations={organizations} />
      </div>
    </main>
  );
}
