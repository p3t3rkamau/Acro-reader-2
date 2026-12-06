import { requireAdmin } from '@/lib/auth/requireAdmin';
import AdminShell from '@/components/admin/AdminShell';
import TrialLinkManager from './TrialLinkManager';

export default async function TrialLinksPage() {
  const session = await requireAdmin();
  return (
    <AdminShell
      active="trialLinks"
      eyebrow="CUSTOMER EVALUATION ACCESS"
      title="Trial document links"
      email={session.user.email ?? undefined}
      description="Create temporary, passwordless access to a selected collection of published aviation manuals."
    >
      <TrialLinkManager />
    </AdminShell>
  );
}
