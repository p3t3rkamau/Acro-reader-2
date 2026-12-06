'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import styles from '../admin.module.scss';

type Revision = {
  id: string;
  revision: string;
  status: 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED' | 'WITHDRAWN';
  storageVisibility: 'PUBLIC' | 'PRIVATE';
};
type DocumentOption = {
  id: string;
  title: string;
  referenceNumber: string | null;
  archivedAt: string | null;
  revisions: Revision[];
};
type TrialLink = {
  id: string;
  label: string;
  createdByEmail: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  items: Array<{ document: { id: string; title: string }; revision: { revision: string } }>;
};

function dateTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export default function TrialLinkManager() {
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [links, setLinks] = useState<TrialLink[]>([]);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [label, setLabel] = useState('');
  const [expiresAt, setExpiresAt] = useState(() => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16));
  const [search, setSearch] = useState('');
  const [createdPath, setCreatedPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    const [documentResponse, linkResponse] = await Promise.all([
      fetch('/api/admin/documents', { cache: 'no-store' }),
      fetch('/api/admin/trial-links', { cache: 'no-store' }),
    ]);
    const [documentResult, linkResult] = await Promise.all([documentResponse.json(), linkResponse.json()]);
    if (!documentResponse.ok) throw new Error(documentResult.error ?? 'Could not load documents.');
    if (!linkResponse.ok) throw new Error(linkResult.error ?? 'Could not load trial links.');
    setDocuments(documentResult.documents as DocumentOption[]);
    setLinks(linkResult.links as TrialLink[]);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/admin/documents', { cache: 'no-store' }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Could not load documents.');
        return result.documents as DocumentOption[];
      }),
      fetch('/api/admin/trial-links', { cache: 'no-store' }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Could not load trial links.');
        return result.links as TrialLink[];
      }),
    ]).then(([documentRows, linkRows]) => {
      if (active) { setDocuments(documentRows); setLinks(linkRows); }
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load trial link management.');
    });
    return () => { active = false; };
  }, []);

  const available = useMemo(() => documents.filter((document) => {
    const current = document.revisions.find((revision) => revision.status === 'PUBLISHED' && revision.storageVisibility === 'PRIVATE');
    const term = search.trim().toLowerCase();
    return !document.archivedAt && current && (!term || `${document.title} ${document.referenceNumber ?? ''}`.toLowerCase().includes(term));
  }), [documents, search]);

  function toggleDocument(document: DocumentOption, checked: boolean) {
    const revision = document.revisions.find((item) => item.status === 'PUBLISHED' && item.storageVisibility === 'PRIVATE');
    if (!revision) return;
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[document.id] = revision.id;
      else delete next[document.id];
      return next;
    });
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    setCreatedPath('');
    const items = Object.entries(selected).map(([documentId, revisionId]) => ({ documentId, revisionId }));
    if (!items.length) { setError('Select at least one document.'); return; }
    const expiry = new Date(expiresAt);
    if (!Number.isFinite(expiry.getTime()) || expiry <= new Date()) { setError('Choose an expiry date and time in the future.'); return; }

    setBusy(true);
    try {
      const response = await fetch('/api/admin/trial-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, expiresAt: expiry.toISOString(), items }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not create the trial link.');
      setCreatedPath(result.path as string);
      setLabel('');
      setSelected({});
      await load();
      setMessage('Trial link created. Copy and share it now; the secret token is not stored in the database and cannot be recovered later.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the trial link.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(link: TrialLink) {
    if (!window.confirm(`Revoke “${link.label}”? Anyone using this link will immediately lose access.`)) return;
    setBusyId(link.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/trial-links', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: link.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not revoke the link.');
      await load();
      setMessage('Trial link revoked.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not revoke the link.');
    } finally {
      setBusyId('');
    }
  }

  const shareUrl = createdPath && typeof window !== 'undefined' ? `${window.location.origin}${createdPath}` : '';

  return (
    <div className={styles.uploadForm}>
      <section className={styles.card}>
        <h2>Create a trial link</h2>
        <p className={styles.pageDescription}>Select multiple published PDFs, set an expiry date and share one private link. Trial links work without an account and only expose the exact revisions selected here.</p>
        <form onSubmit={create} className={styles.uploadForm}>
          <div className={styles.formGrid}>
            <label>Trial name
              <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Q400 operator evaluation" minLength={2} maxLength={120} required />
            </label>
            <label>Access expires
              <input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} required />
              <small>Expiry is interpreted in your local time and stored as UTC.</small>
            </label>
          </div>
          <div className={styles.formGrid}>
            <label className={styles.fullWidth}>Find documents
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search document title or reference…" />
            </label>
          </div>
          <div className={styles.trialDocumentList}>
            {available.map((document) => {
              const revision = document.revisions.find((item) => item.status === 'PUBLISHED' && item.storageVisibility === 'PRIVATE');
              return (
                <label className={styles.trialDocumentChoice} key={document.id}>
                  <input type="checkbox" checked={Boolean(selected[document.id])} onChange={(event) => toggleDocument(document, event.target.checked)} />
                  <span><strong>{document.title}</strong><small>{document.referenceNumber || 'No reference'} · Revision {revision?.revision} · Private storage</small></span>
                </label>
              );
            })}
            {!available.length && <p className={styles.status}>No eligible published documents found. Trial links require private Blob storage.</p>}
          </div>
          <p className={styles.status}>{Object.keys(selected).length} document(s) selected. Maximum 25 per trial link.</p>
          <button type="submit" disabled={busy || !Object.keys(selected).length}>{busy ? 'Creating secure link…' : 'Create trial link'}</button>
        </form>
        {createdPath && (
          <div className={styles.trialCreated}>
            <strong>Copy this link now</strong>
            <p>{shareUrl}</p>
            <button type="button" onClick={() => void navigator.clipboard.writeText(shareUrl)}>Copy trial URL</button>
          </div>
        )}
      </section>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section className={styles.card}>
        <div className={styles.sectionIntro}><div><h2>Trial links</h2><p>Recent links and their current access status.</p></div><span>{links.length} LINKS</span></div>
        {links.map((link) => {
          const expired = new Date(link.expiresAt) <= new Date();
          const status = link.revokedAt ? 'REVOKED' : expired ? 'EXPIRED' : 'ACTIVE';
          return (
            <article className={styles.trialLinkCard} key={link.id}>
              <div className={styles.trialLinkHeader}>
                <div><h3>{link.label}</h3><small>Created {dateTime(link.createdAt)} · Expires {dateTime(link.expiresAt)}</small></div>
                <span className={status === 'ACTIVE' ? styles.trialActive : styles.trialInactive}>{status}</span>
              </div>
              <p>{link.items.map((item) => `${item.document.title} (Rev ${item.revision.revision})`).join(' · ')}</p>
              {!link.revokedAt && !expired && <button type="button" className={styles.dangerButton} disabled={busyId === link.id} onClick={() => void revoke(link)}>{busyId === link.id ? 'Revoking…' : 'Revoke link'}</button>}
            </article>
          );
        })}
        {!links.length && <p className={styles.status}>No trial links have been created.</p>}
      </section>
    </div>
  );
}
