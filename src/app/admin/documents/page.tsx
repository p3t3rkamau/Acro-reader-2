import { requireAdmin } from '@/lib/auth/requireAdmin';
import AdminShell from '@/components/admin/AdminShell';
import { LinkButton } from '@/components/admin/ui';
import DocumentManager from './DocumentManager';

export default async function AdminDocumentsPage() {
  const session = await requireAdmin();

  return (
    <AdminShell
      title="Documents & revisions"
      email={session.user.email ?? undefined}
      description="Review uploaded PDFs, edit document details, inspect revision history and publish approved drafts."
      actions={<LinkButton href="/admin/upload" variant="primary" icon="upload">Upload document</LinkButton>}
    >
      <DocumentManager />
    </AdminShell>
  );
}
