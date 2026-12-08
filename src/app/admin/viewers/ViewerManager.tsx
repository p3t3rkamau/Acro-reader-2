'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ActionMenu, Alert, Button, Card, CardHeader, EmptyState, ErrorState, Field, FormGrid, LoadingState, Modal,
  SearchInput, Status, StatusBadge, accountStatus, ui, useConfirm,
} from '@/components/admin/ui';
import { formatDate } from '@/components/admin/format';

type Viewer = {
  id: string;
  name: string | null;
  email: string;
  status: 'ACTIVE' | 'SUSPENDED';
  emailVerified: string | null;
  createdAt: string;
};

async function fetchViewers(): Promise<Viewer[]> {
  const response = await fetch('/api/admin/viewers');
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Could not load viewer accounts.');
  return result.users as Viewer[];
}

export default function ViewerManager() {
  const [users, setUsers] = useState<Viewer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setUsers(await fetchViewers());
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Could not load viewer accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? users.filter((user) => `${user.name ?? ''} ${user.email}`.toLowerCase().includes(term)) : users;
  }, [users, query]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setCreateError('');
    setError('');
    setMessage('');

    try {
      const response = await fetch('/api/admin/viewers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(form.get('name') ?? '').trim(),
          email: String(form.get('email') ?? '').trim(),
          password: String(form.get('password') ?? ''),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not create the account.');
      formElement.reset();
      setCreating(false);
      setUsers(await fetchViewers());
      setMessage('Viewer account created. Share the login details with the authorised person securely.');
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(user: Viewer, status: 'ACTIVE' | 'SUSPENDED') {
    if (status === 'SUSPENDED') {
      const confirmed = await confirm({
        title: `Suspend ${user.name || user.email}?`,
        description: `Suspend access for ${user.email}.`,
        consequences: [
          'They will no longer be able to open protected PDFs.',
          'You can reactivate the account at any time.',
        ],
        confirmLabel: 'Suspend account',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/viewers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: user.id, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not update the account.');
      setUsers(await fetchViewers());
      setMessage(status === 'SUSPENDED' ? `Access suspended for ${user.email}.` : `Access reactivated for ${user.email}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the account.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={ui.stack}>
      {message && <Alert tone="success" onDismiss={() => setMessage('')}>{message}</Alert>}
      {error && <Alert tone="danger" title="The account could not be updated" onDismiss={() => setError('')}>{error}</Alert>}

      <Card>
        <CardHeader
          title="Authorised viewers"
          description="Accounts created here are verified by the administrator and can open protected PDFs while active."
          actions={<Button variant="primary" icon="plus" onClick={() => { setCreateError(''); setCreating(true); }}>Create viewer account</Button>}
        />
        {loading ? (
          <LoadingState label="Loading viewer accounts…" />
        ) : loadError ? (
          <ErrorState title="Viewer accounts could not be loaded" message={loadError} onRetry={() => void load()} />
        ) : users.length === 0 ? (
          <EmptyState icon="userCheck" title="No viewer accounts yet" description="Create an account for each person who needs to read protected manuals." action={<Button variant="primary" icon="plus" onClick={() => setCreating(true)}>Create viewer account</Button>} />
        ) : (
          <>
            <div className={ui.cardBody} style={{ paddingBottom: 0 }}>
              <SearchInput value={query} onChange={setQuery} placeholder="Search by name or email…" label="Search viewer accounts" />
            </div>
            {filtered.length === 0 ? (
              <EmptyState icon="search" title="No matching accounts" description="Try a different name or email address." />
            ) : (
              <div className={ui.tableWrap} style={{ marginTop: 16 }}>
                <table className={`${ui.table} ${ui.tableStack}`}>
                  <thead><tr><th scope="col">Viewer</th><th scope="col">Status</th><th scope="col">Email</th><th scope="col">Created</th><th scope="col"><span className={ui.srOnly}>Actions</span></th></tr></thead>
                  <tbody>
                    {filtered.map((user) => (
                      <tr key={user.id}>
                        <td data-label="Viewer"><span className={ui.cellPrimary}>{user.name || 'Unnamed viewer'}</span><small>{user.email}</small></td>
                        <td data-label="Status"><Status status={accountStatus(user.status)} /></td>
                        <td data-label="Email">{user.emailVerified ? <StatusBadge tone="success" icon="check">Verified</StatusBadge> : <StatusBadge tone="warning" icon="clock">Not verified</StatusBadge>}</td>
                        <td data-label="Created">{formatDate(user.createdAt)}</td>
                        <td className={ui.cellActions}>
                          <ActionMenu
                            label={`Actions for ${user.email}`}
                            disabled={busy}
                            items={[
                              { label: 'Suspend account', icon: 'pause', tone: 'danger', hidden: user.status !== 'ACTIVE', onSelect: () => void setStatus(user, 'SUSPENDED') },
                              { label: 'Reactivate account', icon: 'restore', hidden: user.status === 'ACTIVE', onSelect: () => void setStatus(user, 'ACTIVE') },
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        busy={busy}
        icon="userCheck"
        tone="primary"
        title="Create viewer account"
        description="The account is created already verified. There is no public registration."
      >
        <form onSubmit={create} className={ui.stack}>
          {createError && <Alert tone="danger" title="The account could not be created">{createError}</Alert>}
          <FormGrid>
            <Field label="Name" optional><input className={ui.input} name="name" maxLength={120} autoComplete="off" /></Field>
            <Field label="Email address"><input className={ui.input} name="email" type="email" autoComplete="off" required /></Field>
          </FormGrid>
          <Field label="Temporary password" hint="Use at least 12 characters. Share it with the viewer through a separate secure channel.">
            <input className={ui.input} name="password" type="password" minLength={12} maxLength={200} autoComplete="new-password" required />
          </Field>
          <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setCreating(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" loading={busy}>Create viewer account</Button>
          </div>
        </form>
      </Modal>
      {dialog}
    </div>
  );
}
