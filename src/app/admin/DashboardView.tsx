import Link from 'next/link';
import {
  Card, CardBody, CardHeader, EmptyState, Icon, LinkButton, StatCard, StatusBadge, ui, type IconName,
} from '@/components/admin/ui';
import { formatDate, formatUtcDateTime, humanise } from '@/components/admin/format';
import type { DashboardData } from './dashboardData';

type Attention = { key: string; tone: 'warning' | 'danger' | 'info'; icon: IconName; title: string; detail: string; href: string; cta: string };

function buildAttention(data: DashboardData): Attention[] {
  const items: Attention[] = [];
  if (data.licences.expiring > 0) items.push({ key: 'expiring', tone: 'warning', icon: 'clock', title: `${data.licences.expiring} ${data.licences.expiring === 1 ? 'licence expires' : 'licences expire'} within 30 days`, detail: 'Review the licence and issue a replacement before access lapses.', href: '/admin/organizations?tab=licences', cta: 'Review licences' });
  if (data.licences.suspended > 0) items.push({ key: 'suspended', tone: 'danger', icon: 'pause', title: `${data.licences.suspended} suspended ${data.licences.suspended === 1 ? 'licence' : 'licences'}`, detail: 'Members of these organisations cannot open documents covered by a suspended licence.', href: '/admin/organizations?tab=licences', cta: 'Review licences' });
  if (data.documents.drafts > 0) items.push({ key: 'drafts', tone: 'warning', icon: 'edit', title: `${data.documents.drafts} draft ${data.documents.drafts === 1 ? 'revision is' : 'revisions are'} waiting to be published`, detail: 'Drafts are stored privately and are not visible to viewers.', href: '/admin/documents', cta: 'Open documents' });
  if (data.invitationsPending > 0) items.push({ key: 'invitations', tone: 'info', icon: 'mail', title: `${data.invitationsPending} pending ${data.invitationsPending === 1 ? 'invitation' : 'invitations'}`, detail: 'Invited people must sign in with the invited email address to accept.', href: '/admin/organizations?tab=members', cta: 'View invitations' });
  if (data.viewers.suspended > 0) items.push({ key: 'viewers', tone: 'info', icon: 'userCheck', title: `${data.viewers.suspended} suspended viewer ${data.viewers.suspended === 1 ? 'account' : 'accounts'}`, detail: 'Suspended viewers cannot open protected PDFs.', href: '/admin/viewers', cta: 'Manage viewers' });
  return items;
}

const toneDot: Record<Attention['tone'], string> = { warning: '#d98a0b', danger: '#c0271c', info: '#1d4ed8' };

export default function DashboardView({ data }: { data: DashboardData }) {
  const attention = buildAttention(data);

  return (
    <div className={ui.stack}>
      <section aria-label="Platform summary" className={ui.statGrid}>
        <StatCard label="Organisations" value={data.organisations} icon="building" tone="info" href="/admin/organizations" hint="Aviation customers" />
        <StatCard label="Active licences" value={data.licences.active} icon="key" tone="success" href="/admin/organizations?tab=licences" hint="Currently in date" />
        <StatCard label="Expiring in 30 days" value={data.licences.expiring} icon="clock" tone={data.licences.expiring ? 'warning' : 'neutral'} href="/admin/organizations?tab=licences" hint={data.licences.expiring ? 'Needs attention' : 'None due'} />
        <StatCard label="Suspended licences" value={data.licences.suspended} icon="pause" tone={data.licences.suspended ? 'danger' : 'neutral'} href="/admin/organizations?tab=licences" hint={data.licences.suspended ? 'Access blocked' : 'None suspended'} />
        <StatCard label="Documents" value={data.documents.total} icon="file" tone="info" href="/admin/documents" hint={`${data.documents.published} published`} />
        <StatCard label="Draft revisions" value={data.documents.drafts} icon="edit" tone={data.documents.drafts ? 'warning' : 'neutral'} href="/admin/documents" hint="Waiting to publish" />
        <StatCard label="Pending invitations" value={data.invitationsPending} icon="mail" tone={data.invitationsPending ? 'warning' : 'neutral'} href="/admin/organizations?tab=members" hint="Not yet accepted" />
        <StatCard label="Viewer accounts" value={data.viewers.active} icon="userCheck" tone="success" href="/admin/viewers" hint={`${data.viewers.suspended} suspended`} />
      </section>

      <div className={ui.dashboardColumns}>
        <Card>
          <CardHeader title="Needs attention" description="Items that may block access or are waiting for an administrator." />
          {attention.length === 0 ? (
            <EmptyState icon="checkCircle" title="Nothing needs attention" description="No licences are expiring or suspended, and there are no drafts or pending invitations." />
          ) : (
            <div>
              {attention.map((item) => (
                <div className={ui.listRow} key={item.key}>
                  <span className={ui.dot} style={{ background: toneDot[item.tone] }} aria-hidden />
                  <div className={ui.listRowMain} style={{ flex: 1 }}>
                    <p className={ui.listRowTitle}>{item.title}</p>
                    <p className={ui.listRowMeta}>{item.detail}</p>
                  </div>
                  <Link href={item.href} className={ui.link}>{item.cta}</Link>
                </div>
              ))}
              {data.expiringLicences.length > 0 && (
                <div className={ui.listRow} style={{ background: 'var(--ar-surface-muted)', display: 'block' }}>
                  <p className={ui.listRowTitle}>Soonest expiries</p>
                  <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
                    {data.expiringLicences.map((licence) => (
                      <li key={licence.id} className={ui.rowBetween}>
                        <span><strong>{licence.organisationName}</strong> <span className={ui.muted}>· {licence.coverage}</span></span>
                        <StatusBadge tone="warning" icon="clock">Expires {formatDate(licence.endsAt)}</StatusBadge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>

        <div className={ui.stack}>
          <Card>
            <CardHeader title="Quick actions" />
            <CardBody>
              <div className={ui.stackSm}>
                <LinkButton href="/admin/upload" variant="primary" icon="upload">Upload document</LinkButton>
                <LinkButton href="/admin/organizations?tab=licences" icon="key">Assign licence</LinkButton>
                <LinkButton href="/admin/organizations" icon="building">Manage organisations</LinkButton>
                <LinkButton href="/admin/viewers" icon="userCheck">Create viewer account</LinkButton>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader title="Recent activity" description="The latest recorded administration, document and licensing events." actions={<LinkButton href="/admin/audit" size="sm" icon="clipboard">View audit logs</LinkButton>} />
        {data.recentActivity.length === 0 ? (
          <EmptyState icon="clipboard" title="No activity recorded yet" description="Administration actions will appear here once they are performed." />
        ) : (
          <div>
            {data.recentActivity.map((event) => (
              <div className={ui.listRow} key={event.id}>
                <div className={ui.listRowMain}>
                  <p className={ui.listRowTitle}>{humanise(event.action)}</p>
                  <p className={ui.listRowMeta}>{event.summary}</p>
                </div>
                <div className={ui.small} style={{ textAlign: 'right', flex: 'none', color: 'var(--ar-text-muted)' }}>
                  <time dateTime={event.createdAt}>{formatUtcDateTime(event.createdAt)}</time>
                  <div>{event.actorEmail ?? 'System'}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <p className={ui.small} style={{ color: 'var(--ar-text-faint)' }}><Icon name="info" style={{ width: 12, height: 12, verticalAlign: '-2px', marginRight: 4 }} />Figures are read live from the AcroReader database each time this page loads.</p>
    </div>
  );
}
