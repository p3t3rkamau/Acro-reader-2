import AdminShell from '@/components/admin/AdminShell';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { prisma } from '@/lib/db/prisma';
import styles from '../admin.module.scss';

export const dynamic = 'force-dynamic';

function formatDate(value: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'UTC',
  }).format(value) + ' UTC';
}

export default async function AuditPage() {
  const session = await requireAdmin();
  const events = await prisma.auditEvent.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100,
  });

  return (
    <AdminShell
      active="audit"
      title="Audit history"
      eyebrow="ACCOUNTABILITY & TRACEABILITY"
      email={session.user.email ?? undefined}
      description="A chronological record of important administration, document and licensing activity."
    >
      <section className={styles.card}>
        <div className={styles.sectionIntro}>
          <div><h2>Recent activity</h2><p>Showing the latest {events.length} recorded events. Newest first.</p></div>
          <span>IMMUTABLE HISTORY</span>
        </div>
        {events.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead><tr><th>Date (UTC)</th><th>Actor</th><th>Action</th><th>Item</th><th>Details</th></tr></thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td><time dateTime={event.createdAt.toISOString()}>{formatDate(event.createdAt)}</time></td>
                    <td>{event.actorEmail ?? 'System'}<small>{event.actorRole ?? 'SYSTEM'}</small></td>
                    <td><strong>{event.action.replaceAll('_', ' ')}</strong><small>{event.entityType}</small></td>
                    <td>{event.entityId ?? '—'}</td>
                    <td>{event.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.helpPanel}><span className={styles.helpIcon}>i</span><div><strong>No activity recorded yet</strong><p>Newly instrumented administration actions will appear here. Existing actions are not backfilled.</p></div></div>
        )}
      </section>
      <p className={styles.pageDescription}>Audit entries are append-only in the application. They do not replace database backups or external security monitoring.</p>
    </AdminShell>
  );
}
