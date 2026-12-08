import { requireAdmin } from '@/lib/auth/requireAdmin';
import AdminShell from '@/components/admin/AdminShell';
import CatalogueManager from './CatalogueManager';

export default async function AdminCataloguePage() {
  const session = await requireAdmin();

  return (
    <AdminShell
      title="Aircraft & folders"
      email={session.user.email ?? undefined}
      description="Maintain the aircraft hierarchy and the document folder structure. Deactivating an item hides it from new selections while preserving its history."
    >
      <CatalogueManager />
    </AdminShell>
  );
}
