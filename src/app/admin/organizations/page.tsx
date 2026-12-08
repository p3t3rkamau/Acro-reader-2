import { requireAdmin } from '@/lib/auth/requireAdmin';
import AdminShell from '@/components/admin/AdminShell';
import OrganizationManager from './OrganizationManager';

export default async function AdminOrganizationsPage() {
  const session = await requireAdmin();

  return (
    <AdminShell
      title="Organisations & licensing"
      email={session.user.email ?? undefined}
      description="Create aviation customers, manage their members and invitations, and assign aircraft or document licences."
    >
      <OrganizationManager />
    </AdminShell>
  );
}
