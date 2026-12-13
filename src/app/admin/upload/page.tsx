import { requireAdmin } from '@/lib/auth/requireAdmin';
import AdminShell from '@/components/admin/AdminShell';
import { Alert } from '@/components/admin/ui';
import UploadDocumentForm from './UploadDocumentForm';

export default async function AdminUploadPage() {
  const session = await requireAdmin();

  return (
    <AdminShell
      title="Upload document"
      email={session.user.email ?? undefined}
      description="Assign a PDF to aircraft variants and a folder. Every upload is saved as a private draft; publish it from revision history after review."
    >
      <div style={{ display: 'grid', gap: 20, maxWidth: 860 }}>
        <Alert tone="info">The catalogue is publicly browsable, but PDF files are stored privately and require an authorised viewer account to open.</Alert>
        <UploadDocumentForm />
      </div>
    </AdminShell>
  );
}
