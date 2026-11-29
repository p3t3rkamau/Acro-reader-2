import { requireAdmin } from '@/lib/auth/requireAdmin';
import AdminShell from '@/components/admin/AdminShell';
import OrganizationManager from './OrganizationManager';

export default async function AdminOrganizationsPage() {
  const session = await requireAdmin();

  return (
    <AdminShell
      active="organizations"
      eyebrow="ORGANISATION & LICENSING"
      title="Organisations and access"
      description="Create aviation customers, manage memberships and assign aircraft or document licences."
      email={session.user.email ?? undefined}
    >
      <OrganizationManager />
    </AdminShell>
  );
}
