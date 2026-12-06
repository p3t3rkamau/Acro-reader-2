'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import styles from '../../admin/admin.module.scss';

type EligibleDocument = { id: string; title: string; referenceNumber: string | null; description: string | null };
type Revision = {
  id: string;
  revision: string;
  effectiveDate: string;
  status: 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED' | 'WITHDRAWN';
  changeSummary: string | null;
  originalFileName: string | null;
  sizeBytes: string | null;
  createdAt: string;
  publishedAt: string | null;
};
type Edition = {
  id: string;
  documentId: string;
  titleOverride: string | null;
  referenceNumberOverride: string | null;
  descriptionOverride: string | null;
  document: { id: string; title: string; referenceNumber: string | null; description: string | null };
  revisions: Revision[];
};

type Props = { organizationId: string; organizationName: string; canEdit: boolean };

function uploadToBlob(url: string, file: File, onProgress: (value: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.timeout = 15 * 60 * 1000;
    xhr.setRequestHeader('Content-Type', 'application/pdf');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.min(100, Math.round(event.loaded / event.total * 100)));
    };
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? (onProgress(100), resolve()) : reject(new Error('Private Blob rejected the PDF upload.'));
    xhr.onerror = () => reject(new Error('The connection to private Blob storage failed.'));
    xhr.ontimeout = () => reject(new Error('The upload timed out. Check storage before retrying.'));
    xhr.onabort = () => reject(new Error('The PDF upload was cancelled.'));
    xhr.send(file);
  });
}

function formatBytes(value: string | null) {
  if (!value) return '—';
  const bytes = Number(value);
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export default function OrganizationEditionManager({ organizationId, organizationName, canEdit }: Props) {
  const [editions, setEditions] = useState<Edition[]>([]);
  const [documents, setDocuments] = useState<EligibleDocument[]>([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState('');
  const [titleOverride, setTitleOverride] = useState('');
  const [referenceOverride, setReferenceOverride] = useState('');
  const [descriptionOverride, setDescriptionOverride] = useState('');
  const [revision, setRevision] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [changeSummary, setChangeSummary] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const response = await fetch(`/api/organizations/${organizationId}/editions`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Could not load organisation editions.');
    setEditions(result.editions as Edition[]);
    setDocuments(result.eligibleDocuments as EligibleDocument[]);
  }, [organizationId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/organizations/${organizationId}/editions`, { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Could not load organisation editions.');
        return result;
      })
      .then((result) => {
        if (active) {
          setEditions(result.editions as Edition[]);
          setDocuments(result.eligibleDocuments as EligibleDocument[]);
        }
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load organisation editions.'); });
    return () => { active = false; };
  }, [organizationId]);

  const existingDocumentIds = useMemo(() => new Set(editions.map((edition) => edition.documentId)), [editions]);
  const availableDocuments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return documents.filter((document) =>
      !existingDocumentIds.has(document.id) &&
      (!term || `${document.title} ${document.referenceNumber ?? ''}`.toLowerCase().includes(term)),
    );
  }, [documents, existingDocumentIds, search]);

  async function createEdition() {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`/api/organizations/${organizationId}/editions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: selectedDocumentId,
          titleOverride: titleOverride.trim() || null,
          referenceNumberOverride: referenceOverride.trim() || null,
          descriptionOverride: descriptionOverride.trim() || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not create the custom edition.');
      setSelectedDocumentId(''); setTitleOverride(''); setReferenceOverride(''); setDescriptionOverride('');
      await load();
      setMessage('Custom edition created. Upload its first PDF revision below.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the custom edition.');
    } finally { setBusy(false); }
  }

  async function uploadRevision(edition: Edition) {
    if (!file) { setError('Choose a PDF file first.'); return; }
    if (!file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
      setError('Only PDF files can be uploaded.'); return;
    }
    if (!revision.trim()) { setError('Enter the custom revision number.'); return; }

    setBusy(true); setProgress(0); setError(''); setMessage('');
    try {
      const planResponse = await fetch(`/api/organizations/${organizationId}/editions/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ editionId: edition.id, originalFileName: file.name, revision: revision.trim(), fileSize: file.size }),
      });
      const plan = await planResponse.json();
      if (!planResponse.ok) throw new Error(plan.error ?? 'Could not prepare the PDF upload.');

      await uploadToBlob(plan.presignedUrl as string, file, setProgress);

      const registerResponse = await fetch(`/api/organizations/${organizationId}/editions/${edition.id}/revisions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pathname: plan.pathname,
          revision: revision.trim(),
          effectiveDate,
          originalFileName: file.name,
          changeSummary: changeSummary.trim() || null,
        }),
      });
      const registered = await registerResponse.json();
      if (!registerResponse.ok) throw new Error(registered.error ?? 'The PDF uploaded but could not be registered.');
      setFile(null); setRevision(''); setChangeSummary('');
      await load();
      setMessage('PDF uploaded and verified. It is saved as a draft; publish it when it is approved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload the custom PDF.');
    } finally { setBusy(false); }
  }

  async function restoreStandard(edition: Edition) {
    if (!window.confirm(`Restore the standard AcroReader version of “${edition.document.title}” for ${organizationName}? The custom edition will be archived, but its revision history and stored PDFs will be retained.`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`/api/organizations/${organizationId}/editions/${edition.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore-standard' }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not restore the standard edition.');
      await load();
      setMessage('The standard document is active again for this organisation. Custom revision history has been retained.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not restore the standard edition.');
    } finally { setBusy(false); }
  }

  async function publishRevision(edition: Edition, item: Revision) {
    if (!window.confirm(`Publish custom revision ${item.revision} for ${edition.document.title}? This replaces the previous custom revision for this organisation only.`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`/api/organizations/${organizationId}/editions/${edition.id}/revisions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish', revisionId: item.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not publish the custom revision.');
      await load();
      setMessage('Custom edition published. Members of this organisation will now see it instead of the standard revision.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not publish the custom revision.');
    } finally { setBusy(false); }
  }

  return (
    <div className={styles.uploadForm}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section className={styles.card}>
        <h2>{organizationName} · Custom editions</h2>
        <p className={styles.pageDescription}>Create an organisation-specific version of an existing licensed manual. The standard AcroReader document remains unchanged and other organisations cannot see this edition.</p>
        {!canEdit ? <p className={styles.status}>You have read-only access to these editions. Ask an organisation OWNER, ADMIN or EDITOR to make changes.</p> : (
          <>
            <div className={styles.formGrid}>
              <label className={styles.fullWidth}>Find a licensed standard document
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title or reference…" />
              </label>
              <label className={styles.fullWidth}>Standard document
                <select value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)}>
                  <option value="">Choose a document…</option>
                  {availableDocuments.map((document) => <option key={document.id} value={document.id}>{document.title}{document.referenceNumber ? ` · ${document.referenceNumber}` : ''}</option>)}
                </select>
              </label>
              <label>Custom title (optional)
                <input value={titleOverride} onChange={(event) => setTitleOverride(event.target.value)} maxLength={180} placeholder="Use standard title if blank" />
              </label>
              <label>Custom reference (optional)
                <input value={referenceOverride} onChange={(event) => setReferenceOverride(event.target.value)} maxLength={120} placeholder="Use standard reference if blank" />
              </label>
              <label className={styles.fullWidth}>Description override (optional)
                <textarea value={descriptionOverride} onChange={(event) => setDescriptionOverride(event.target.value)} maxLength={4000} rows={3} placeholder="Organisation-specific notes…" />
              </label>
            </div>
            <button type="button" disabled={busy || !selectedDocumentId} onClick={() => void createEdition()}>Create custom edition</button>
            {!availableDocuments.length && <p className={styles.status}>No additional licensed documents are available to customise, or all eligible documents already have an edition.</p>}
          </>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.sectionIntro}><div><h2>Organisation editions</h2><p>Each edition has an independent PDF revision history.</p></div><span>{editions.length} EDITIONS</span></div>
        {editions.map((edition) => (
          <article className={styles.trialLinkCard} key={edition.id}>
            <div className={styles.trialLinkHeader}>
              <div><h3>{edition.titleOverride || edition.document.title}</h3><small>{edition.referenceNumberOverride || edition.document.referenceNumber || 'No reference'} · Standard document: {edition.document.title}</small></div>
              <span className={edition.revisions.some((item) => item.status === 'PUBLISHED') ? styles.trialActive : styles.trialInactive}>{edition.revisions.some((item) => item.status === 'PUBLISHED') ? 'CUSTOM ACTIVE' : 'NOT PUBLISHED'}</span>
            </div>
            {edition.descriptionOverride && <p>{edition.descriptionOverride}</p>}
            {canEdit && <button type="button" className={styles.dangerButton} disabled={busy} onClick={() => void restoreStandard(edition)}>Restore standard version</button>}
            {canEdit && (
              <div className={styles.formGrid}>
                <label>Revision
                  <input value={revision} onChange={(event) => setRevision(event.target.value)} placeholder="e.g. 02" maxLength={40} />
                </label>
                <label>Effective date
                  <input type="date" value={effectiveDate} onChange={(event) => setEffectiveDate(event.target.value)} required />
                </label>
                <label className={styles.fullWidth}>PDF file
                  <input type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                </label>
                <label className={styles.fullWidth}>Change summary
                  <textarea value={changeSummary} onChange={(event) => setChangeSummary(event.target.value)} rows={2} maxLength={4000} placeholder="What changed in this revision?" />
                </label>
              </div>
            )}
            {canEdit && <button type="button" disabled={busy || !file} onClick={() => void uploadRevision(edition)}>{busy ? `Uploading… ${progress}%` : 'Upload revision as draft'}</button>}
            {edition.revisions.length > 0 ? (
              <div className={styles.tableWrap} style={{ marginTop: 14 }}>
                <table className={styles.adminTable}>
                  <thead><tr><th>Revision</th><th>Effective</th><th>Status</th><th>File</th><th>Action</th></tr></thead>
                  <tbody>{edition.revisions.map((item) => <tr key={item.id}>
                    <td>{item.revision}</td>
                    <td>{new Date(item.effectiveDate).toLocaleDateString()}</td>
                    <td>{item.status}</td>
                    <td>{item.originalFileName || 'PDF'} <small>{formatBytes(item.sizeBytes)}</small></td>
                    <td>{canEdit && item.status === 'DRAFT' ? <button type="button" disabled={busy} onClick={() => void publishRevision(edition, item)}>Publish</button> : item.status === 'PUBLISHED' ? 'Live' : '—'}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            ) : <p className={styles.status}>No custom PDF has been uploaded yet. The standard document remains active until the first custom revision is published.</p>}
          </article>
        ))}
        {!editions.length && <p className={styles.status}>No custom editions have been created for this organisation.</p>}
      </section>
    </div>
  );
}
