import AdminShell from '@/components/admin/AdminShell';
import { formatUtcDateTime, humanise } from '@/components/admin/format';
import { Alert, Card, CardHeader, EmptyState, StatusBadge, ui, type IconName, type Tone } from '@/components/admin/ui';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

/** Colour hints the kind of change: red = removal/blocking, amber = reversible state change, green = creation/approval. */
function describeAction(action: string): { tone: Tone; icon: IconName } {
  if (/(REVOK|DELET|SUSPEND)/.test(action)) return { tone: 'danger', icon: 'xCircle' };
  if (/(ARCHIV|UNPUBLISH|WITHDRAW|SUPERSED|EXPIR|MIGRAT)/.test(action)) return { tone: 'warning', icon: 'alert' };
  if (/(CREAT|PUBLISH|ACCEPT|REACTIVAT|RESTOR|UPLOAD|ADDED|GRANT|REGISTER)/.test(action)) return { tone: 'success', icon: 'checkCircle' };
  return { tone: 'neutral', icon: 'info' };
}

export default async function AuditPage() {
  const session = await requireAdmin();
  let events: Awaited<ReturnType<typeof prisma.auditEvent.findMany>> | null = null;
  try {
    events = await prisma.auditEvent.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 });
  } catch (cause) {
    console.error('Audit history could not be loaded.', cause);
  }

  return (
    <AdminShell
      title="Audit logs"
      email={session.user.email ?? undefined}
      description="A chronological record of important administration, document and licensing activity. Times are shown in UTC."
    >
      {!events ? (
        <Alert tone="danger" title="The audit history could not be loaded">The database did not respond. Reload this page to try again.</Alert>
      ) : (
        <div className={ui.stack}>
          <Card>
            <CardHeader title="Recent activity" description={`Showing the latest ${events.length} recorded ${events.length === 1 ? 'event' : 'events'}, newest first.`} actions={<StatusBadge tone="info" icon="lock">Append-only history</StatusBadge>} />
            {events.length === 0 ? (
              <EmptyState icon="clipboard" title="No activity recorded yet" description="Newly instrumented administration actions will appear here. Existing actions are not backfilled." />
            ) : (
              <div className={ui.tableWrap}>
                <table className={`${ui.table} ${ui.tableStack}`}>
                  <thead><tr><th scope="col">Date (UTC)</th><th scope="col">Action</th><th scope="col">Actor</th><th scope="col">Details</th><th scope="col">Item</th></tr></thead>
                  <tbody>
                    {events.map((event) => {
                      const { tone, icon } = describeAction(event.action);
                      return (
                        <tr key={event.id}>
                          <td data-label="Date (UTC)"><time dateTime={event.createdAt.toISOString()}>{formatUtcDateTime(event.createdAt)}</time></td>
                          <td data-label="Action"><StatusBadge tone={tone} icon={icon}>{humanise(event.action)}</StatusBadge><small>{event.entityType.replaceAll('_', ' ')}</small></td>
                          <td data-label="Actor">{event.actorEmail ?? 'System'}<small>{event.actorRole ?? 'SYSTEM'}</small></td>
                          <td data-label="Details">{event.summary}</td>
                          <td data-label="Item" className={ui.mono}>{event.entityId ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <p className={`${ui.small} ${ui.muted}`}>Audit entries are append-only in the application. They do not replace database backups or external security monitoring.</p>
        </div>
      )}
    </AdminShell>
  );
}
