import { requireAdmin } from '@/lib/auth/requireAdmin';
import AdminShell from '@/components/admin/AdminShell';
import ViewerManager from './ViewerManager';

export default async function AdminViewersPage() {
  const session = await requireAdmin();

  return (
    <AdminShell
      title="Viewer accounts"
      email={session.user.email ?? undefined}
      description="Create accounts for people who need to read protected aviation manuals, and suspend or reactivate their access. There is no public self-registration."
    >
      <ViewerManager />
    </AdminShell>
  );
}
