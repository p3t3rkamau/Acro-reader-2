'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from '../admin.module.scss';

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
async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not complete the request.');
  return body as T;
}
function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleString() : 'No limit';
}
function stateOf(licence: Licence, now: number) {
  if (licence.status !== 'ACTIVE') return licence.status;
  if (licence.endsAt && new Date(licence.endsAt).getTime() <= now) return 'EXPIRED';
  if (licence.startsAt && new Date(licence.startsAt).getTime() > now) return 'SCHEDULED';
  return 'ACTIVE';
}

export default function LicenceOversight({ organizationId }: { organizationId: string }) {
  const [licences, setLicences] = useState<Licence[]>([]);
  const [coverage, setCoverage] = useState<Record<string, CoveredDocument[]>>({});
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const [licenceResult, historyResult] = await Promise.all([
      requestJson<{ entitlements: Licence[]; coveredDocuments: Record<string, CoveredDocument[]> }>(`/api/organizations/${organizationId}/entitlements`),
      requestJson<{ events: HistoryEvent[] }>(`/api/admin/organizations/${organizationId}/licence-history`),
    ]);
    setLicences(licenceResult.entitlements);
    setCoverage(licenceResult.coveredDocuments);
    setHistory(historyResult.events);
  }, [organizationId]);
  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load licence details.')); }, [load]);

  const changeStatus = async (licenceId: string, action: 'SUSPEND' | 'REACTIVATE' | 'REVOKE') => {
    setBusy(true); setError('');
    try {
      await requestJson(`/api/organizations/${organizationId}/entitlements/${licenceId}`, {
        method: 'PATCH', body: JSON.stringify({ action }),
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update licence.');
    } finally { setBusy(false); }
  };

  const now = Date.now();
  const expiring = licences.filter((licence) => licence.status === 'ACTIVE' && licence.endsAt
    && new Date(licence.endsAt).getTime() > now
    && new Date(licence.endsAt).getTime() <= now + 30 * 24 * 60 * 60 * 1000);
  const expired = licences.filter((licence) => licence.status === 'ACTIVE' && licence.endsAt && new Date(licence.endsAt).getTime() <= now);

  return <section className={styles.card}>
    <div className={styles.sectionIntro}>
      <div><h2>Licence oversight</h2><p>Effective coverage, lifecycle controls and the organisation’s complete recorded licence activity.</p></div>
      <span>{licences.length} LICENCES</span>
    </div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.licenceStats}>
      <div><strong>{licences.filter((item) => stateOf(item, now) === 'ACTIVE').length}</strong><span>Currently active</span></div>
      <div><strong>{expiring.length}</strong><span>Expiring in 30 days</span></div>
      <div><strong>{expired.length}</strong><span>Past expiry date</span></div>
      <div><strong>{licences.filter((item) => item.status === 'SUSPENDED').length}</strong><span>Suspended</span></div>
    </div>
    {licences.length === 0 ? <p>No licences have been issued to this organisation.</p> : licences.map((licence) => {
      const state = stateOf(licence, now);
      const docs = coverage[licence.id] ?? [];
      const isOpen = expanded.includes(licence.id);
      const variantNames = licence.variants.map((item) => item.variant.name);
      return <article className={styles.licenceOversightCard} key={licence.id}>
        <div className={styles.licenceOversightHeader}>
          <div><strong>{variantNames.length ? variantNames.join(', ') : 'Document-only licence'}</strong><small>Created {dateLabel(licence.createdAt)}</small></div>
          <span className={state === 'ACTIVE' ? styles.licenceActive : state === 'EXPIRED' ? styles.licenceExpired : styles.licenceNeutral}>{state}</span>
        </div>
        <div className={styles.licenceDates}><span>Starts: {dateLabel(licence.startsAt)}</span><span>Expires: {dateLabel(licence.endsAt)}</span><span>{docs.length} covered documents</span></div>
        {state === 'ACTIVE' && licence.endsAt && new Date(licence.endsAt).getTime() <= now + 30 * 86400000 && <p className={styles.licenceWarning}>This licence expires within 30 days.</p>}
        <div className={styles.licenceActions}>
          <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => setExpanded((current) => isOpen ? current.filter((id) => id !== licence.id) : [...current, licence.id])}>{isOpen ? 'Hide coverage' : 'Show covered documents'}</button>
          {licence.status === 'ACTIVE' && <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => void changeStatus(licence.id, 'SUSPEND')}>Suspend</button>}
          {licence.status === 'SUSPENDED' && <button type="button" disabled={busy} onClick={() => void changeStatus(licence.id, 'REACTIVATE')}>Reactivate</button>}
          {(licence.status === 'ACTIVE' || licence.status === 'SUSPENDED') && <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => { if (window.confirm('Revoke this licence permanently? A revoked licence cannot be reactivated.')) void changeStatus(licence.id, 'REVOKE'); }}>Revoke</button>}
        </div>
        {isOpen && <div className={styles.coverageList}>
          <strong>All covered published documents</strong>
          {docs.length ? docs.map((doc) => <div key={doc.id}><span>{doc.title}{doc.referenceNumber ? ` · ${doc.referenceNumber}` : ''}</span><small>{doc.coveredByAircraft ? 'Aircraft variant coverage' : ''}{doc.coveredByAircraft && doc.explicitException ? ' + ' : ''}{doc.explicitException ? 'Individual document exception' : ''}</small></div>) : <p>No currently published documents match this licence.</p>}
          <strong>Individual document exceptions</strong>
          {licence.documentGrants.length ? licence.documentGrants.map((grant) => <div key={grant.document.id}><span>{grant.document.title}</span><small>Explicit exception</small></div>) : <p>No individual exceptions.</p>}
        </div>}
      </article>;
    })}
    <div className={styles.licenceHistory}>
      <div className={styles.sectionIntro}><div><h3>Complete licence history</h3><p>Creation, suspension, reactivation, revocation and document-exception events.</p></div><span>{history.length} EVENTS</span></div>
      {history.length ? <div className={styles.tableWrap}><table className={styles.adminTable}>
        <thead><tr><th>Date</th><th>Action</th><th>Actor</th><th>Details</th></tr></thead>
        <tbody>{history.map((event) => <tr key={event.id}><td>{dateLabel(event.createdAt)}</td><td><strong>{event.action.replaceAll('_', ' ')}</strong></td><td>{event.actorEmail ?? 'System'}<small>{event.actorRole ?? 'SYSTEM'}</small></td><td>{event.summary}</td></tr>)}</tbody>
      </table></div> : <p>No licence history events have been recorded yet.</p>}
    </div>
  </section>;
}
