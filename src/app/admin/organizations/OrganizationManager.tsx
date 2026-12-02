'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import styles from '../admin.module.scss';
import LicenceOversight from './LicenceOversight';

type User = {
  id: string;
  name: string | null;
  email: string;
  status: 'ACTIVE' | 'SUSPENDED';
  emailVerified: string | null;
};

type Organization = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  _count: { memberships: number; entitlements: number };
};

type Member = {
  id: string;
  userId: string;
  role: 'OWNER' | 'ADMIN' | 'EDITOR' | 'VIEWER';
  status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  user: { name: string | null; email: string; status: string; emailVerified: string | null };
};

type Variant = {
  id: string;
  name: string;
  modelName: string;
  manufacturerName: string;
};

type Entitlement = {
  id: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  startsAt: string | null;
  endsAt: string | null;
  variants: { variant: { id: string; name: string } }[];
  documentGrants: { document: { id: string; title: string; referenceNumber: string | null } }[];
};

type DocumentItem = { id: string; title: string; referenceNumber: string | null };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'The request could not be completed.');
  return body as T;
}

export default function OrganizationManager() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [memberUserId, setMemberUserId] = useState('');
  const [memberRole, setMemberRole] = useState<'ADMIN' | 'EDITOR' | 'VIEWER'>('VIEWER');
  const [organizationName, setOrganizationName] = useState('');
  const [organizationSlug, setOrganizationSlug] = useState('');
  const [organizationDescription, setOrganizationDescription] = useState('');

  const [selectedVariants, setSelectedVariants] = useState<string[]>([]);
  const [documentOnly, setDocumentOnly] = useState(false);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [grantEntitlementId, setGrantEntitlementId] = useState('');
  const [grantDocumentId, setGrantDocumentId] = useState('');

  const selectedOrganization = organizations.find((item) => item.id === selectedId) ?? null;
  const activeEntitlements = entitlements.filter((item) => item.status === 'ACTIVE');

  const loadOrganizations = useCallback(async () => {
    const result = await api<{ organizations: Organization[] }>('/api/admin/organizations');
    setOrganizations(result.organizations);
    setSelectedId((current) => current || result.organizations[0]?.id || '');
  }, []);

  useEffect(() => {
    let alive = true;
    async function loadInitial() {
      try {
        const [orgResult, userResult, optionsResult, docsResult] = await Promise.all([
          api<{ organizations: Organization[] }>('/api/admin/organizations'),
          api<{ users: User[] }>('/api/admin/viewers'),
          api<{ manufacturers: { name: string; models: { name: string; variants: { id: string; name: string }[] }[] }[] }>('/api/admin/catalogue-options'),
          api<{ documents: DocumentItem[] }>('/api/admin/documents'),
        ]);
        if (!alive) return;
        setOrganizations(orgResult.organizations);
        setSelectedId(orgResult.organizations[0]?.id ?? '');
        setUsers(userResult.users.filter((user) => user.status === 'ACTIVE' && user.emailVerified));
        setVariants(optionsResult.manufacturers.flatMap((manufacturer: { name: string; models: { name: string; variants: { id: string; name: string }[] }[] }) =>
          manufacturer.models.flatMap((model) => model.variants.map((variant) => ({
            ...variant,
            manufacturerName: manufacturer.name,
            modelName: model.name,
          }))),
        ));
        setDocuments(docsResult.documents.map(({ id, title, referenceNumber }) => ({ id, title, referenceNumber })));
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : 'Could not load organisation management.');
      } finally {
        if (alive) setLoading(false);
      }
    }
    void loadInitial();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!selectedOrganization) return;
    setOrganizationName(selectedOrganization.name);
    setOrganizationSlug(selectedOrganization.slug);
    setOrganizationDescription(selectedOrganization.description ?? '');
  }, [selectedOrganization]);

  const loadOrganizationDetails = useCallback(async (organizationId: string) => {
    if (!organizationId) {
      setMembers([]);
      setEntitlements([]);
      return;
    }
    const [memberResult, entitlementResult] = await Promise.all([
      api<{ members: Member[] }>(`/api/organizations/${organizationId}/members`),
      api<{ entitlements: Entitlement[] }>(`/api/organizations/${organizationId}/entitlements`),
    ]);
    setMembers(memberResult.members);
    setEntitlements(entitlementResult.entitlements);
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    void loadOrganizationDetails(selectedId).catch((cause) => {
      setError(cause instanceof Error ? cause.message : 'Could not load organisation details.');
    });
  }, [selectedId, loadOrganizationDetails]);

  const run = async (task: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await task();
      setMessage(successMessage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const createOrganization = () => run(async () => {
    const result = await api<{ organization: Organization }>('/api/admin/organizations', {
      method: 'POST',
      body: JSON.stringify({ name, slug, description, ...(ownerUserId ? { ownerUserId } : { ownerEmail }) }),
    });
    await loadOrganizations();
    setSelectedId(result.organization.id);
    setName('');
    setSlug('');
    setDescription('');
    setOwnerUserId('');
    setOwnerEmail('');
  }, 'Organisation created and its initial owner assigned.');

  const updateOrganization = () => run(async () => {
    if (!selectedId) return;
    await api('/api/admin/organizations', {
      method: 'PATCH',
      body: JSON.stringify({ id: selectedId, name: organizationName, slug: organizationSlug, description: organizationDescription }),
    });
    await loadOrganizations();
  }, 'Organisation details saved.');

  const updateMember = (userId: string, patch: { role?: string; status?: string }) =>
    run(async () => {
      await api(`/api/organizations/${selectedId}/members`, {
        method: 'PATCH',
        body: JSON.stringify({ userId, ...patch }),
      });
      await loadOrganizationDetails(selectedId);
    }, 'Membership updated.');

  const addExistingMember = () => run(async () => {
    if (!selectedId || !memberUserId) throw new Error('Select a registered viewer first.');
    await api(`/api/organizations/${selectedId}/members`, { method: 'POST', body: JSON.stringify({ userId: memberUserId, role: memberRole }) });
    setMemberUserId(''); setMemberRole('VIEWER'); await loadOrganizationDetails(selectedId);
  }, 'Existing viewer added to the organisation.');

  const createLicence = () => run(async () => {
    if (!documentOnly && selectedVariants.length === 0) throw new Error('Select at least one aircraft variant, or choose a document-only licence.');
    await api(`/api/organizations/${selectedId}/entitlements`, {
      method: 'POST',
      body: JSON.stringify({
        variantIds: documentOnly ? [] : selectedVariants,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
      }),
    });
    setSelectedVariants([]);
    setDocumentOnly(false);
    setStartsAt('');
    setEndsAt('');
    await loadOrganizationDetails(selectedId);
  }, 'Aircraft licence created. It covers all published documents assigned to the selected variants.');

  const revokeLicence = (entitlementId: string) => run(async () => {
    await api(`/api/organizations/${selectedId}/entitlements/${entitlementId}`, { method: 'DELETE' });
    await loadOrganizationDetails(selectedId);
  }, 'Licence revoked. Access is blocked on the next document request.');

  const grantDocument = () => run(async () => {
    if (!grantEntitlementId || !grantDocumentId) throw new Error('Select a licence and a document.');
    await api(`/api/organizations/${selectedId}/entitlements/${grantEntitlementId}/documents`, {
      method: 'POST',
      body: JSON.stringify({ documentId: grantDocumentId }),
    });
    setGrantDocumentId('');
    await loadOrganizationDetails(selectedId);
  }, 'Document-level exception granted.');

  const removeDocumentGrant = (entitlementId: string, documentId: string) => run(async () => {
    await api(`/api/organizations/${selectedId}/entitlements/${entitlementId}/documents`, {
      method: 'DELETE',
      body: JSON.stringify({ documentId }),
    });
    await loadOrganizationDetails(selectedId);
  }, 'Document-level exception removed.');

  const groupedVariants = useMemo(() => {
    const groups = new Map<string, Variant[]>();
    for (const variant of variants) {
      const key = `${variant.manufacturerName} · ${variant.modelName}`;
      groups.set(key, [...(groups.get(key) ?? []), variant]);
    }
    return [...groups.entries()];
  }, [variants]);

  if (loading) return <div className={styles.card}>Loading organisation management…</div>;

  return (
    <div className={styles.uploadForm}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <section className={styles.card}>
        <h2>Create an organisation</h2>
        <p>Assign an existing verified account or invite a new first owner by email. The invitation expires after seven days.</p>
        <div className={styles.formGrid}>
          <label>Organisation name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Example Aviation Ltd" /></label>
          <label>URL slug<input value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} placeholder="example-aviation" /></label>
          <label className={styles.fullWidth}>Description<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Optional organisation details" /></label>
          <label className={styles.fullWidth}>Existing owner (optional)
            <select value={ownerUserId} onChange={(event) => { setOwnerUserId(event.target.value); if (event.target.value) setOwnerEmail(''); }}>
              <option value="">Invite a new owner by email instead</option>
              {users.map((user) => <option key={user.id} value={user.id}>{user.name ? `${user.name} — ` : ''}{user.email}</option>)}
            </select>
          </label>
          <label className={styles.fullWidth}>First owner email
            <input type="email" value={ownerEmail} disabled={Boolean(ownerUserId)} onChange={(event) => setOwnerEmail(event.target.value)} placeholder="owner@airline.com" />
          </label>
          <button type="button" disabled={busy || !name.trim() || !slug.trim() || (!ownerUserId && !ownerEmail.trim())} onClick={createOrganization}>Create organisation</button>
        </div>
      </section>

      <section className={styles.card}>
        <h2>Organisation workspace</h2>
        {organizations.length === 0 ? <p>No organisations have been created yet.</p> : <>
          <div className={styles.formGrid}>
            <label className={styles.fullWidth}>Select organisation
              <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name} ({organization.slug})</option>)}
              </select>
            </label>
          </div>
          {selectedOrganization && <>
            <LicenceOversight organizationId={selectedId} />
            <p>{members.length} memberships · {entitlements.length} licences</p>
            <h3>Organisation details</h3>
            <div className={styles.formGrid}>
              <label>Organisation name<input value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} /></label>
              <label>URL slug<input value={organizationSlug} onChange={(event) => setOrganizationSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} /></label>
              <label className={styles.fullWidth}>Description<input value={organizationDescription} onChange={(event) => setOrganizationDescription(event.target.value)} /></label>
              <button type="button" disabled={busy || !organizationName.trim() || !organizationSlug.trim()} onClick={updateOrganization}>Save organisation details</button>
            </div>
            <h3>Memberships and roles</h3>
            {members.length === 0 ? <p>No members yet.</p> : <div className={styles.tableWrap}>
              <table className={styles.adminTable}>
                <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>{members.map((member) => <tr key={member.id}>
                  <td>{member.user.name || 'Unnamed'}<small>{member.user.email}</small></td>
                  <td><select aria-label={`Role for ${member.user.email}`} value={member.role} disabled={busy} onChange={(event) => updateMember(member.userId, { role: event.target.value })}>
                    <option value="OWNER">Owner</option><option value="ADMIN">Admin</option><option value="EDITOR">Editor</option><option value="VIEWER">Viewer</option>
                  </select></td>
                  <td>{member.status}</td>
                  <td><select aria-label={`Status for ${member.user.email}`} value={member.status} disabled={busy} onChange={(event) => updateMember(member.userId, { status: event.target.value })}>
                    <option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="REVOKED">Revoked</option>
                  </select></td>
                </tr>)}</tbody>
              </table>
            </div>}

            <h3>Add an existing viewer</h3>
            <p>Select an active, verified account already registered in AcroReader. The member is added immediately without an email invitation.</p>
            <div className={styles.formGrid}>
              <label>Registered viewer<select value={memberUserId} onChange={(event) => setMemberUserId(event.target.value)}><option value="">Select a viewer</option>{users.filter((user) => !members.some((member) => member.userId === user.id && member.status === 'ACTIVE')).map((user) => <option key={user.id} value={user.id}>{user.name ? `${user.name} — ` : ''}{user.email}</option>)}</select></label>
              <label>Organisation role<select value={memberRole} onChange={(event) => setMemberRole(event.target.value as typeof memberRole)}><option value="VIEWER">Viewer</option><option value="EDITOR">Editor</option><option value="ADMIN">Organisation admin</option></select></label>
              <button type="button" disabled={busy || !memberUserId} onClick={addExistingMember}>Add existing viewer</button>
            </div>

            <h3>Invite a member</h3>
            <p>Send a seven-day invitation. The recipient must sign in using the invited email address and accept it.</p>
            <div className={styles.formGrid}>
              <label>Member email<input type="email" id="org-member-email" placeholder="colleague@airline.com" /></label>
              <label>Organisation role<select id="org-member-role"><option value="VIEWER">Viewer</option><option value="EDITOR">Editor</option><option value="ADMIN">Organisation admin</option></select></label>
              <button type="button" disabled={busy} onClick={() => {
                const email = (document.getElementById('org-member-email') as HTMLInputElement | null)?.value.trim();
                const role = (document.getElementById('org-member-role') as HTMLSelectElement | null)?.value;
                if (!email || !selectedId) { setError('Enter a member email address.'); return; }
                void run(async () => { await api(`/api/organizations/${selectedId}/invitations`, { method: 'POST', body: JSON.stringify({ email, role }) }); }, 'Invitation email sent.');
              }}>Send invitation</button>
            </div>

            <h3>Aircraft licences</h3>
            <p>An aircraft licence automatically covers all published documents linked to its selected variants.</p>
            <div className={styles.formGrid}>
              <label className={styles.fullWidth} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" checked={documentOnly} onChange={(event) => { setDocumentOnly(event.target.checked); setSelectedVariants([]); }} style={{ width: 16, minHeight: 16 }} />
                Create a document-only licence for a one-off exception (no aircraft-series access)
              </label>
              {!documentOnly && <fieldset className={styles.fullWidth}>
                <legend>Aircraft variants</legend>
                {groupedVariants.map(([group, items]) => <div key={group} style={{ marginBottom: 12 }}>
                  <strong>{group}</strong>
                  <div className={styles.variantChoices}>{items.map((variant) => <label key={variant.id}>
                    <input type="checkbox" checked={selectedVariants.includes(variant.id)} onChange={(event) => setSelectedVariants((current) => event.target.checked ? [...current, variant.id] : current.filter((id) => id !== variant.id))} />
                    {variant.name}
                  </label>)}</div>
                </div>)}
              </fieldset>}
              <label>Licence starts (optional)<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
              <label>Licence expires (optional)<input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
              <button type="button" disabled={busy || (!documentOnly && selectedVariants.length === 0)} onClick={createLicence}>{documentOnly ? 'Create document-only licence' : 'Create aircraft licence'}</button>
            </div>

            {entitlements.map((entitlement) => <div key={entitlement.id} className={styles.entitlementCard}>
              <div><strong>{entitlement.status} licence</strong><small>{entitlement.startsAt ? new Date(entitlement.startsAt).toLocaleDateString() : 'Immediately'} → {entitlement.endsAt ? new Date(entitlement.endsAt).toLocaleDateString() : 'No expiry'}</small></div>
              <p>{entitlement.variants.map((item) => item.variant.name).join(', ') || 'Document-only grants'}</p>
              {entitlement.documentGrants.map((grant) => <div className={styles.grantRow} key={grant.document.id}>
                <span>{grant.document.title}</span>
                <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => removeDocumentGrant(entitlement.id, grant.document.id)}>Remove exception</button>
              </div>)}
              {entitlement.status === 'ACTIVE' && <button className={styles.dangerButton} type="button" disabled={busy} onClick={() => revokeLicence(entitlement.id)}>Revoke licence</button>}
            </div>)}

            <h3>Grant an individual document exception</h3>
            <p>Use this when an organisation needs one specific document without receiving the full aircraft-series licence.</p>
            <div className={styles.formGrid}>
              <label>Active licence<select value={grantEntitlementId} onChange={(event) => setGrantEntitlementId(event.target.value)}><option value="">Select licence</option>{activeEntitlements.map((item) => <option key={item.id} value={item.id}>{item.variants.map((variant) => variant.variant.name).join(', ') || 'Document-only licence'}</option>)}</select></label>
              <label>Document<select value={grantDocumentId} onChange={(event) => setGrantDocumentId(event.target.value)}><option value="">Select document</option>{documents.map((document) => <option key={document.id} value={document.id}>{document.title}{document.referenceNumber ? ` — ${document.referenceNumber}` : ''}</option>)}</select></label>
              <button type="button" disabled={busy || !grantEntitlementId || !grantDocumentId} onClick={grantDocument}>Grant document access</button>
            </div>
          </>}
        </>}
      </section>
    </div>
  );
}
