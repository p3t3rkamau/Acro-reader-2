'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ActionMenu, Alert, Button, Card, CardHeader, CheckField, EmptyState, ErrorState, Field, FormGrid, LinkButton, LoadingState,
  Modal, SearchInput, SegmentedControl, Status, StatusBadge, revisionStatus, ui, useConfirm,
} from '@/components/admin/ui';
import { formatDate, formatDateTime } from '@/components/admin/format';

type Revision = {
  id: string;
  revision: string;
  versionNumber: number;
  effectiveDate: string;
  status: 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED' | 'WITHDRAWN';
  originalFileName: string | null;
  sizeBytes: string | null;
  createdAt: string;
  publishedAt: string | null;
  changeSummary: string | null;
  storageVisibility: 'PUBLIC' | 'PRIVATE';
};
type DocumentRecord = {
  id: string;
  title: string;
  referenceNumber: string | null;
  description: string | null;
  categoryId: string;
  archivedAt: string | null;
  isRestricted: boolean;
  category: { id: string; title: string };
  variants: Array<{ variant: { id: string; name: string; model: { name: string; manufacturer: { name: string } } } }>;
  revisions: Revision[];
};

type ViewFilter = 'active' | 'archived' | 'all';

function formatBytes(value: string | null) {
  if (!value) return '—';
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function fetchDocuments(): Promise<DocumentRecord[]> {
  const response = await fetch('/api/admin/documents', { cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Could not load documents.');
  return result.documents as DocumentRecord[];
}

export default function DocumentManager() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [query, setQuery] = useState('');
  const [historyId, setHistoryId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [viewFilter, setViewFilter] = useState<ViewFilter>('active');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setDocuments(await fetchDocuments());
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Could not load documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => ({
    active: documents.filter((document) => !document.archivedAt).length,
    archived: documents.filter((document) => document.archivedAt).length,
    all: documents.length,
  }), [documents]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return documents.filter((document) => {
      const matchesView = viewFilter === 'all'
        || (viewFilter === 'archived' ? Boolean(document.archivedAt) : !document.archivedAt);
      const matchesQuery = !term || [
        document.title,
        document.referenceNumber ?? '',
        document.category.title,
        ...document.variants.map((item) => `${item.variant.model.manufacturer.name} ${item.variant.model.name} ${item.variant.name}`),
      ].join(' ').toLowerCase().includes(term);
      return matchesView && matchesQuery;
    });
  }, [documents, query, viewFilter]);

  const historyDocument = documents.find((document) => document.id === historyId) ?? null;
  const editingDocument = documents.find((document) => document.id === editingId) ?? null;

  async function runDocumentAction(document: DocumentRecord, action: 'unpublish-document' | 'archive-document' | 'restore-document') {
    const confirmed = await confirm(
      action === 'unpublish-document'
        ? {
          title: 'Move published revision to Draft?',
          description: `The currently published revision of “${document.title}” will become a draft.`,
          consequences: ['It disappears from the public catalogue immediately.', 'Its PDF and revision history are kept.'],
          confirmLabel: 'Move to Draft',
          tone: 'warning',
        }
        : action === 'archive-document'
          ? {
            title: `Archive “${document.title}”?`,
            description: 'Archived documents are removed from the catalogue.',
            consequences: ['Viewers will no longer be able to open it.', 'You can restore it later from the Archived filter.'],
            confirmLabel: 'Archive document',
            tone: 'warning',
          }
          : {
            title: `Restore “${document.title}”?`,
            description: 'The document returns to the catalogue.',
            consequences: ['Its revision statuses remain unchanged.', 'It is only visible to viewers if it has a published revision.'],
            confirmLabel: 'Restore document',
            tone: 'primary',
          },
    );
    if (!confirmed) return;

    setBusyId(document.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, documentId: document.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not update this document.');
      setDocuments(await fetchDocuments());
      setMessage(action === 'unpublish-document'
        ? 'Published revision moved to Draft. Its PDF and history have been preserved.'
        : action === 'archive-document'
          ? 'Document archived. You can restore it from the Archived filter.'
          : 'Document restored. It is visible in the catalogue again if it has a published revision.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this document.');
    } finally {
      setBusyId('');
    }
  }

  async function permanentlyDelete(document: DocumentRecord) {
    // The exact title must be typed before the action is enabled; the server re-validates it.
    const confirmed = await confirm({
      title: 'Permanently delete this document?',
      description: `“${document.title}” and everything attached to it will be removed.`,
      consequences: [
        'Every revision record for this document is deleted.',
        'All verified private PDF files are deleted from Blob storage.',
        'This cannot be undone. To keep the history, archive the document instead.',
      ],
      confirmLabel: 'Permanently delete',
      tone: 'danger',
      requireText: { value: document.title, label: 'Confirm by typing the document title' },
    });
    if (!confirmed) return;

    setBusyId(document.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/documents', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId: document.id, confirmTitle: document.title }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not permanently delete this document.');
      setDocuments(await fetchDocuments());
      setHistoryId('');
      setEditingId('');
      setMessage(`Document permanently deleted, including ${result.deletedFiles ?? 0} private PDF file(s).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not permanently delete this document.');
    } finally {
      setBusyId('');
    }
  }

  async function publish(revisionId: string) {
    const confirmed = await confirm({
      title: 'Publish this draft?',
      description: 'Viewers will receive this revision as the current document.',
      consequences: ['The currently published version is archived in revision history.', 'Its PDF and history are kept.'],
      confirmLabel: 'Publish draft',
      tone: 'primary',
    });
    if (!confirmed) return;
    setBusyId(revisionId);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish-revision', revisionId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not publish this revision.');
      setDocuments(await fetchDocuments());
      setMessage('Draft published. The previous published version is now archived in revision history.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not publish this revision.');
    } finally {
      setBusyId('');
    }
  }

  async function save(event: FormEvent<HTMLFormElement>, document: DocumentRecord) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const variantIds = form.getAll('variantIds').map(String);
    setBusyId(document.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update-document',
          documentId: document.id,
          title: form.get('title'),
          referenceNumber: form.get('referenceNumber'),
          description: form.get('description'),
          categoryId: form.get('categoryId'),
          variantIds,
          isRestricted: form.get('isRestricted') === 'on',
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not save document details.');
      setDocuments(await fetchDocuments());
      setEditingId('');
      setMessage('Document details updated.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save document details.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className={ui.stack}>
      {message && <Alert tone="success" onDismiss={() => setMessage('')}>{message}</Alert>}
      {error && !editingDocument && <Alert tone="danger" title="That action could not be completed" onDismiss={() => setError('')}>{error}</Alert>}

      <Card>
        <CardHeader
          title="Document library"
          description="Drafts and archived documents are managed here and are not shown in the public catalogue."
        />
        {loading ? (
          <LoadingState label="Loading uploaded documents…" rows={5} />
        ) : loadError ? (
          <ErrorState title="Documents could not be loaded" message={loadError} onRetry={() => void load()} />
        ) : documents.length === 0 ? (
          <EmptyState icon="file" title="No documents have been uploaded" description="Upload a PDF, assign it to aircraft variants and a folder, then publish it to authorised viewers." action={<LinkButton href="/admin/upload" variant="primary" icon="upload">Upload document</LinkButton>} />
        ) : (
          <>
            <div className={ui.cardBody} style={{ paddingBottom: 0 }}>
              <div className={ui.rowBetween}>
                <SearchInput value={query} onChange={setQuery} placeholder="Search title, reference, folder or aircraft…" label="Search documents" />
                <SegmentedControl<ViewFilter>
                  label="Show documents"
                  value={viewFilter}
                  onChange={setViewFilter}
                  options={[{ value: 'active', label: 'Active', count: counts.active }, { value: 'archived', label: 'Archived', count: counts.archived }, { value: 'all', label: 'All', count: counts.all }]}
                />
              </div>
            </div>
            {filtered.length === 0 ? (
              <EmptyState icon="search" title="No documents match" description="Try a different search, or switch the filter to show archived documents." />
            ) : (
              <div className={ui.tableWrap} style={{ marginTop: 16 }}>
                <table className={`${ui.table} ${ui.tableStack}`}>
                  <thead><tr><th scope="col">Document</th><th scope="col">Aircraft</th><th scope="col">Current revision</th><th scope="col">Access</th><th scope="col"><span className={ui.srOnly}>Actions</span></th></tr></thead>
                  <tbody>
                    {filtered.map((document) => {
                      const current = document.revisions.find((revision) => revision.status === 'PUBLISHED');
                      const drafts = document.revisions.filter((revision) => revision.status === 'DRAFT').length;
                      const rowBusy = busyId === document.id || document.revisions.some((revision) => revision.id === busyId);
                      const variantNames = document.variants.map((item) => item.variant.name);
                      return (
                        <tr key={document.id}>
                          <td data-label="Document">
                            <span className={ui.cellPrimary}>{document.title}</span>
                            <small>{document.referenceNumber || 'No reference number'} · {document.category.title}</small>
                          </td>
                          <td data-label="Aircraft" title={document.variants.map((item) => `${item.variant.model.manufacturer.name} / ${item.variant.model.name} / ${item.variant.name}`).join('\n')}>
                            {variantNames.slice(0, 3).join(', ') || '—'}{variantNames.length > 3 && <small>+{variantNames.length - 3} more</small>}
                          </td>
                          <td data-label="Current revision">
                            {document.archivedAt
                              ? <StatusBadge tone="neutral" icon="archive">Archived</StatusBadge>
                              : current
                                ? <StatusBadge tone="success" icon="checkCircle">Live · {current.revision} (v{current.versionNumber})</StatusBadge>
                                : <StatusBadge tone="warning" icon="alert">Not published</StatusBadge>}
                            {drafts > 0 && !document.archivedAt && <small>{drafts} draft {drafts === 1 ? 'revision' : 'revisions'}</small>}
                            {document.archivedAt && <small>Archived {formatDate(document.archivedAt)}</small>}
                          </td>
                          <td data-label="Access">
                            {document.isRestricted
                              ? <StatusBadge tone="special" icon="lock">Restricted</StatusBadge>
                              : <span className={ui.muted}>Covered by aircraft licence</span>}
                          </td>
                          <td className={ui.cellActions}>
                            <ActionMenu
                              label={`Actions for ${document.title}`}
                              disabled={rowBusy}
                              items={[
                                { label: `View revision history (${document.revisions.length})`, icon: 'history', onSelect: () => setHistoryId(document.id) },
                                { label: 'Edit details', icon: 'edit', onSelect: () => { setError(''); setEditingId(document.id); } },
                                { type: 'divider' },
                                { label: 'Move published revision to Draft', icon: 'edit', hidden: !current || Boolean(document.archivedAt), onSelect: () => void runDocumentAction(document, 'unpublish-document') },
                                { label: 'Archive document', icon: 'archive', hidden: Boolean(document.archivedAt), onSelect: () => void runDocumentAction(document, 'archive-document') },
                                { label: 'Restore document', icon: 'restore', hidden: !document.archivedAt, onSelect: () => void runDocumentAction(document, 'restore-document') },
                                { type: 'divider' },
                                { label: 'Permanently delete…', icon: 'trash', tone: 'danger', onSelect: () => void permanentlyDelete(document) },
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
            <div className={ui.cardBody} style={{ paddingTop: 12 }}>
              <p className={`${ui.small} ${ui.muted}`} style={{ margin: 0 }}>{filtered.length} of {documents.length} document {documents.length === 1 ? 'record' : 'records'} shown.</p>
            </div>
          </>
        )}
      </Card>

      {/* Revision history */}
      <Modal
        open={Boolean(historyDocument) && !editingDocument}
        onClose={() => setHistoryId('')}
        busy={Boolean(busyId)}
        wide
        icon="history"
        tone="primary"
        title="Revision history"
        description={historyDocument ? `${historyDocument.title}${historyDocument.referenceNumber ? ` · ${historyDocument.referenceNumber}` : ''}` : undefined}
      >
        {historyDocument && (
          historyDocument.revisions.length === 0 ? (
            <EmptyState icon="file" title="No revisions" description="No revisions have been uploaded for this document." />
          ) : (
            <div className={ui.tableWrap}>
              <table className={`${ui.table} ${ui.tableStack}`}>
                <thead><tr><th scope="col">Revision</th><th scope="col">Status</th><th scope="col">Effective</th><th scope="col">Uploaded</th><th scope="col"><span className={ui.srOnly}>Actions</span></th></tr></thead>
                <tbody>
                  {historyDocument.revisions.map((revision) => (
                    <tr key={revision.id}>
                      <td data-label="Revision"><span className={ui.cellPrimary}>{revision.revision} · Version {revision.versionNumber}</span><small>{revision.originalFileName || 'PDF'} · {formatBytes(revision.sizeBytes)}</small></td>
                      <td data-label="Status"><Status status={revisionStatus(revision.status)} /></td>
                      <td data-label="Effective">{formatDate(revision.effectiveDate)}</td>
                      <td data-label="Uploaded">{formatDateTime(revision.createdAt)}<small>{revision.storageVisibility === 'PRIVATE' ? 'Private storage' : 'Public storage (legacy)'}</small></td>
                      <td className={ui.cellActions}>
                        <div className={ui.row} style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <LinkButton size="sm" external icon="external" href={`/api/documents/${historyDocument.id}/file?revision=${revision.id}`}>{revision.status === 'DRAFT' ? 'Preview draft' : 'Open PDF'}</LinkButton>
                          {revision.status === 'DRAFT' && <Button size="sm" variant="primary" disabled={Boolean(busyId)} onClick={() => void publish(revision.id)}>Publish draft</Button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </Modal>

      {/* Edit details */}
      <Modal
        open={Boolean(editingDocument)}
        onClose={() => setEditingId('')}
        busy={Boolean(busyId)}
        wide
        icon="edit"
        tone="primary"
        title="Edit document details"
        description="Changes apply to the document record. Revisions and PDFs are not affected."
      >
        {editingDocument && (
          <form className={ui.stack} onSubmit={(event) => save(event, editingDocument)}>
            {error && <Alert tone="danger" title="Document details could not be saved">{error}</Alert>}
            <FormGrid>
              <Field label="Document title"><input className={ui.input} name="title" defaultValue={editingDocument.title} required maxLength={180} /></Field>
              <Field label="Reference number" optional><input className={ui.input} name="referenceNumber" defaultValue={editingDocument.referenceNumber ?? ''} maxLength={120} /></Field>
              <Field label="Description" optional full><textarea className={ui.textarea} name="description" defaultValue={editingDocument.description ?? ''} rows={3} /></Field>
              <Field label="Folder / department" hint="To move a document, re-upload it into the correct folder.">
                <input className={ui.input} value={editingDocument.category.title} readOnly />
              </Field>
              <div className={ui.field}>
                <span className={ui.label}>Aircraft applicability</span>
                <p style={{ margin: 0 }}>{editingDocument.variants.map((item) => item.variant.name).join(', ') || '—'}</p>
                <p className={ui.hint}>To change aircraft applicability, use catalogue management. This editor preserves existing variant links.</p>
              </div>
            </FormGrid>
            <CheckField
              name="isRestricted"
              defaultChecked={editingDocument.isRestricted}
              label="Restricted document"
              hint="Require an explicit document licence, even when the organisation has an aircraft-series licence."
            />
            <input type="hidden" name="categoryId" value={editingDocument.categoryId} />
            {editingDocument.variants.map((item) => <input key={item.variant.id} type="hidden" name="variantIds" value={item.variant.id} />)}
            <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
              <Button onClick={() => setEditingId('')} disabled={Boolean(busyId)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={Boolean(busyId)}>Save document details</Button>
            </div>
          </form>
        )}
      </Modal>
      {dialog}
    </div>
  );
}
