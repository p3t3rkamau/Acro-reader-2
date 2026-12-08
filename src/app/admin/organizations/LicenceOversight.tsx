'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ActionMenu, Alert, Button, Card, CardHeader, EmptyState, ErrorState, LoadingState, Modal, StatCard, Status, StatusBadge,
  licenceStatus, ui, useConfirm,
} from '@/components/admin/ui';
import { formatDateTime, humanise } from '@/components/admin/format';

type CoveredDocument = {
  id: string; title: string; referenceNumber: string | null;
  coveredByAircraft: boolean; explicitException: boolean;
};
type Licence = {
  id: string; status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED' | 'EXPIRED';
  startsAt: string | null; endsAt: string | null; createdAt: string;
  variants: { variant: { id: string; name: string; model: { name: string; manufacturer: { name: string } } } }[];
  documentGrants: { document: { id: string; title: string; referenceNumber: string | null } }[];
};
type HistoryEvent = {
  id: string; action: string; summary: string; actorEmail: string | null;
  actorRole: string | null; createdAt: string; metadata: unknown;
};
export type LicenceView = 'licences' | 'activity';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not complete the request.');
  return body as T;
}
const dateLabel = (value: string | null) => (value ? formatDateTime(value) : 'No limit');
const DAY = 86_400_000;

function stateOf(licence: Licence, now: number) {
  if (licence.status !== 'ACTIVE') return licence.status;
  if (licence.endsAt && new Date(licence.endsAt).getTime() <= now) return 'EXPIRED';
  if (licence.startsAt && new Date(licence.startsAt).getTime() > now) return 'SCHEDULED';
  return 'ACTIVE';
}

function historyTone(action: string) {
  if (/(REVOK|SUSPEND|REMOVED)/.test(action)) return licenceStatus('REVOKED').tone;
  if (/(CREAT|REACTIVAT|GRANT|ADDED)/.test(action)) return 'success' as const;
  return 'neutral' as const;
}

/**
 * Licence lifecycle for one organisation. `view` selects the licence table or the history table.
 * `version` changes whenever the parent mutates licences so this view refetches.
 */
export default function LicenceOversight({ organizationId, view, version, onRemoveException }: {
  organizationId: string; view: LicenceView; version: number;
  onRemoveException: (licenceId: string, documentId: string) => Promise<boolean>;
}) {
  const [licences, setLicences] = useState<Licence[]>([]);
  const [coverage, setCoverage] = useState<Record<string, CoveredDocument[]>>({});
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [coverageId, setCoverageId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    const [licenceResult, historyResult] = await Promise.all([
      requestJson<{ entitlements: Licence[]; coveredDocuments: Record<string, CoveredDocument[]> }>(`/api/organizations/${organizationId}/entitlements`),
      requestJson<{ events: HistoryEvent[] }>(`/api/admin/organizations/${organizationId}/licence-history`),
    ]);
    setLicences(licenceResult.entitlements);
    setCoverage(licenceResult.coveredDocuments);
    setHistory(historyResult.events);
  }, [organizationId]);

  const reload = useCallback(async () => {
    setLoadError('');
    try { await load(); } catch (cause) { setLoadError(cause instanceof Error ? cause.message : 'Could not load licence details.'); }
  }, [load]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void reload().finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [reload, version]);

  const changeStatus = async (licence: Licence, action: 'SUSPEND' | 'REACTIVATE' | 'REVOKE') => {
    const label = licence.variants.map((item) => item.variant.name).join(', ') || 'document-only licence';
    if (action === 'REVOKE') {
      const confirmed = await confirm({
        title: 'Revoke this licence?',
        description: `Licence: ${label}.`,
        consequences: [
          'Access to documents covered by this licence is blocked on the next document request.',
          'A revoked licence cannot be reactivated. To restore access you must create a new licence.',
        ],
        confirmLabel: 'Revoke licence',
        tone: 'danger',
      });
      if (!confirmed) return;
    } else if (action === 'SUSPEND') {
      const confirmed = await confirm({
        title: 'Suspend this licence?',
        description: `Licence: ${label}.`,
        consequences: ['Documents covered by this licence become unavailable until it is reactivated.', 'Suspending is reversible; revoking is not.'],
        confirmLabel: 'Suspend licence',
        tone: 'warning',
      });
      if (!confirmed) return;
    }
    setBusy(true); setError('');
    try {
      await requestJson(`/api/organizations/${organizationId}/entitlements/${licence.id}`, {
        method: 'PATCH', body: JSON.stringify({ action }),
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update licence.');
    } finally { setBusy(false); }
  };

  const removeException = async (licence: Licence, doc: { id: string; title: string }) => {
    const confirmed = await confirm({
      title: 'Remove this document exception?',
      description: `“${doc.title}”`,
      consequences: ['The organisation loses explicit access to this document through this licence.', 'Access continues only if an aircraft licence also covers the document.'],
      confirmLabel: 'Remove exception',
      tone: 'danger',
    });
    if (!confirmed) return;
    await onRemoveException(licence.id, doc.id);
  };

  if (loading) return <Card><LoadingState label="Loading licences…" rows={4} /></Card>;
  if (loadError) return <Card><ErrorState title="Licence details could not be loaded" message={loadError} onRetry={() => { setLoading(true); void reload().finally(() => setLoading(false)); }} /></Card>;

  const now = Date.now();
  const expiring = licences.filter((licence) => licence.status === 'ACTIVE' && licence.endsAt
    && new Date(licence.endsAt).getTime() > now && new Date(licence.endsAt).getTime() <= now + 30 * DAY);
  const expired = licences.filter((licence) => licence.status === 'ACTIVE' && licence.endsAt && new Date(licence.endsAt).getTime() <= now);
  const suspended = licences.filter((item) => item.status === 'SUSPENDED');
  const activeCount = licences.filter((item) => stateOf(item, now) === 'ACTIVE').length;
  const coverageLicence = licences.find((licence) => licence.id === coverageId) ?? null;

  if (view === 'activity') {
    return (
      <Card>
        <CardHeader title="Licence history" description="Creation, suspension, reactivation, revocation and document-exception events for this organisation." actions={<StatusBadge tone="neutral">{history.length} {history.length === 1 ? 'event' : 'events'}</StatusBadge>} />
        {history.length === 0 ? (
          <EmptyState icon="history" title="No licence history yet" description="Events appear here when licences are created or changed." />
        ) : (
          <div className={ui.tableWrap}>
            <table className={`${ui.table} ${ui.tableStack}`}>
              <thead><tr><th scope="col">Date</th><th scope="col">Action</th><th scope="col">Actor</th><th scope="col">Details</th></tr></thead>
              <tbody>
                {history.map((event) => (
                  <tr key={event.id}>
                    <td data-label="Date">{dateLabel(event.createdAt)}</td>
                    <td data-label="Action"><StatusBadge tone={historyTone(event.action)}>{humanise(event.action)}</StatusBadge></td>
                    <td data-label="Actor">{event.actorEmail ?? 'System'}<small>{event.actorRole ?? 'SYSTEM'}</small></td>
                    <td data-label="Details">{event.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    );
  }

  return (
    <div className={ui.stack}>
      {error && <Alert tone="danger" title="The licence could not be updated" onDismiss={() => setError('')}>{error}</Alert>}
      <section className={ui.statGrid} aria-label="Licence summary">
        <StatCard label="Currently active" value={activeCount} icon="checkCircle" tone="success" />
        <StatCard label="Expiring in 30 days" value={expiring.length} icon="clock" tone={expiring.length ? 'warning' : 'neutral'} />
        <StatCard label="Past expiry date" value={expired.length} icon="alert" tone={expired.length ? 'warning' : 'neutral'} hint={expired.length ? 'Still marked active' : undefined} />
        <StatCard label="Suspended" value={suspended.length} icon="pause" tone={suspended.length ? 'danger' : 'neutral'} />
      </section>

      <Card>
        <CardHeader title="Licences" description="An aircraft licence covers every published, non-restricted document linked to its variants." />
        {licences.length === 0 ? (
          <EmptyState icon="key" title="No licences issued" description="Assign an aircraft or document-only licence so this organisation's members can open documents." />
        ) : (
          <div className={ui.tableWrap}>
            <table className={`${ui.table} ${ui.tableStack}`}>
              <thead><tr><th scope="col">Coverage</th><th scope="col">Status</th><th scope="col">Starts</th><th scope="col">Expires</th><th scope="col">Documents</th><th scope="col"><span className={ui.srOnly}>Actions</span></th></tr></thead>
              <tbody>
                {licences.map((licence) => {
                  const state = stateOf(licence, now);
                  const endsSoon = state === 'ACTIVE' && licence.endsAt && new Date(licence.endsAt).getTime() <= now + 30 * DAY;
                  const docs = coverage[licence.id] ?? [];
                  const names = licence.variants.map((item) => item.variant.name);
                  return (
                    <tr key={licence.id}>
                      <td data-label="Coverage"><span className={ui.cellPrimary}>{names.length ? names.join(', ') : 'Document-only licence'}</span><small>Created {dateLabel(licence.createdAt)}</small></td>
                      <td data-label="Status"><Status status={licenceStatus(endsSoon ? 'EXPIRING' : state)} /></td>
                      <td data-label="Starts">{dateLabel(licence.startsAt)}</td>
                      <td data-label="Expires">{dateLabel(licence.endsAt)}</td>
                      <td data-label="Documents">{docs.length} covered{licence.documentGrants.length > 0 && <small>{licence.documentGrants.length} individual {licence.documentGrants.length === 1 ? 'exception' : 'exceptions'}</small>}</td>
                      <td className={ui.cellActions}>
                        <ActionMenu
                          label={`Actions for licence ${names.join(', ') || 'document-only'}`}
                          disabled={busy}
                          items={[
                            { label: 'View covered documents', icon: 'eye', onSelect: () => setCoverageId(licence.id) },
                            { type: 'divider', hidden: licence.status !== 'ACTIVE' && licence.status !== 'SUSPENDED' },
                            { label: 'Suspend licence', icon: 'pause', hidden: licence.status !== 'ACTIVE', onSelect: () => void changeStatus(licence, 'SUSPEND') },
                            { label: 'Reactivate licence', icon: 'restore', hidden: licence.status !== 'SUSPENDED', onSelect: () => void changeStatus(licence, 'REACTIVATE') },
                            { label: 'Revoke licence', icon: 'xCircle', tone: 'danger', hidden: licence.status !== 'ACTIVE' && licence.status !== 'SUSPENDED', onSelect: () => void changeStatus(licence, 'REVOKE') },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={Boolean(coverageLicence)} onClose={() => setCoverageId('')} wide icon="key" tone="primary" title="Licence coverage"
        description={coverageLicence ? (coverageLicence.variants.map((item) => item.variant.name).join(', ') || 'Document-only licence') : undefined}>
        {coverageLicence && (
          <div className={ui.stack}>
            <div>
              <h3 className={ui.formSectionTitle}>Covered published documents</h3>
              {(coverage[coverageLicence.id] ?? []).length ? (
                <ul className={ui.plainList}>
                  {(coverage[coverageLicence.id] ?? []).map((doc) => (
                    <li key={doc.id} className={ui.rowBetween}>
                      <span>{doc.title}{doc.referenceNumber ? <span className={ui.muted}> · {doc.referenceNumber}</span> : null}</span>
                      <span className={ui.row}>
                        {doc.coveredByAircraft && <StatusBadge tone="info" icon="plane">Aircraft coverage</StatusBadge>}
                        {doc.explicitException && <StatusBadge tone="special" icon="star">Individual exception</StatusBadge>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className={ui.hint}>No currently published documents match this licence.</p>}
            </div>
            <div>
              <h3 className={ui.formSectionTitle}>Individual document exceptions</h3>
              {coverageLicence.documentGrants.length ? (
                <ul className={ui.plainList}>
                  {coverageLicence.documentGrants.map((grant) => (
                    <li key={grant.document.id} className={ui.rowBetween}>
                      <span>{grant.document.title}</span>
                      <Button size="sm" variant="dangerOutline" onClick={() => void removeException(coverageLicence, grant.document)}>Remove exception</Button>
                    </li>
                  ))}
                </ul>
              ) : <p className={ui.hint}>No individual exceptions.</p>}
            </div>
          </div>
        )}
      </Modal>
      {dialog}
    </div>
  );
}
