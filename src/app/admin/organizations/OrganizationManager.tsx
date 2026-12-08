'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActionMenu, Alert, Button, Card, CardBody, CardFooter, CardHeader, CheckField, EmptyState, ErrorState, Field, FieldGroup, FormGrid,
  LoadingState, Modal, SearchInput, Status, StatusBadge, TabPanel, Tabs, invitationStatus, membershipStatus, ui, useConfirm,
} from '@/components/admin/ui';
import { formatDate, formatDateTime } from '@/components/admin/format';
import { useTabParam } from '@/components/admin/useTabParam';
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

type Invitation = { id: string; email: string; role: Member['role']; expiresAt: string; acceptedAt: string | null; revokedAt: string | null; createdAt: string };

type Variant = {
  id: string;
  name: string;
  modelName: string;
  manufacturerName: string;
};

type Entitlement = {
  id: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED' | 'EXPIRED';
  startsAt: string | null;
  endsAt: string | null;
  variants: { variant: { id: string; name: string } }[];
  documentGrants: { document: { id: string; title: string; referenceNumber: string | null } }[];
};

type DocumentItem = { id: string; title: string; referenceNumber: string | null };
type Dialog = '' | 'create-org' | 'add-member' | 'invite' | 'licence' | 'exception';

const TABS = ['all', 'overview', 'members', 'licences', 'activity'] as const;
const roleLabel: Record<Member['role'], string> = { OWNER: 'Owner', ADMIN: 'Organisation admin', EDITOR: 'Editor', VIEWER: 'Viewer' };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'The request could not be completed.');
  return body as T;
}

const toSlug = (value: string) => value.toLowerCase().replace(/[^a-z0-9-]/g, '-');

export default function OrganizationManager() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [invitationsError, setInvitationsError] = useState('');
  const [entitlements, setEntitlements] = useState<Entitlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState<Dialog>('');
  const [query, setQuery] = useState('');
  const [licenceVersion, setLicenceVersion] = useState(0);
  const [tab, setTab] = useTabParam(TABS, 'all');
  const { confirm, dialog: confirmDialog } = useConfirm();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [memberUserId, setMemberUserId] = useState('');
  const [memberRole, setMemberRole] = useState<'ADMIN' | 'EDITOR' | 'VIEWER'>('VIEWER');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'EDITOR' | 'VIEWER'>('VIEWER');
  const [inviteFieldError, setInviteFieldError] = useState('');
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

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [orgResult, userResult, optionsResult, docsResult] = await Promise.all([
        api<{ organizations: Organization[] }>('/api/admin/organizations'),
        api<{ users: User[] }>('/api/admin/viewers'),
        api<{ manufacturers: { name: string; models: { name: string; variants: { id: string; name: string }[] }[] }[] }>('/api/admin/catalogue-options'),
        api<{ documents: DocumentItem[] }>('/api/admin/documents'),
      ]);
      setOrganizations(orgResult.organizations);
      setSelectedId((current) => current || orgResult.organizations[0]?.id || '');
      setUsers(userResult.users.filter((user) => user.status === 'ACTIVE' && user.emailVerified));
      setVariants(optionsResult.manufacturers.flatMap((manufacturer) =>
        manufacturer.models.flatMap((model) => model.variants.map((variant) => ({
          ...variant,
          manufacturerName: manufacturer.name,
          modelName: model.name,
        }))),
      ));
      setDocuments(docsResult.documents.map(({ id, title, referenceNumber }) => ({ id, title, referenceNumber })));
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Could not load organisation management.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadInitial(); }, [loadInitial]);

  useEffect(() => {
    if (!selectedOrganization) return;
    setOrganizationName(selectedOrganization.name);
    setOrganizationSlug(selectedOrganization.slug);
    setOrganizationDescription(selectedOrganization.description ?? '');
  }, [selectedOrganization]);

  const loadOrganizationDetails = useCallback(async (organizationId: string) => {
    if (!organizationId) {
      setMembers([]);
      setInvitations([]);
      setEntitlements([]);
      return;
    }
    const [memberResult, entitlementResult] = await Promise.all([
      api<{ members: Member[] }>(`/api/organizations/${organizationId}/members`),
      api<{ entitlements: Entitlement[] }>(`/api/organizations/${organizationId}/entitlements`),
    ]);
    setMembers(memberResult.members);
    setEntitlements(entitlementResult.entitlements);
    // Invitations are informational; a failure here must not hide members or licences.
    try {
      const invitationResult = await api<{ invitations: Invitation[] }>(`/api/organizations/${organizationId}/invitations`);
      setInvitations(invitationResult.invitations);
      setInvitationsError('');
    } catch (cause) {
      setInvitations([]);
      setInvitationsError(cause instanceof Error ? cause.message : 'Could not load invitations.');
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    void loadOrganizationDetails(selectedId).catch((cause) => {
      setError(cause instanceof Error ? cause.message : 'Could not load organisation details.');
    });
  }, [selectedId, loadOrganizationDetails]);

  const run = async (task: () => Promise<void>, successMessage: string): Promise<boolean> => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await task();
      setMessage(successMessage);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The operation failed.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openDialog = (next: Dialog) => { setError(''); setMessage(''); setInviteFieldError(''); setDialog(next); };

  const createOrganization = async () => {
    const ok = await run(async () => {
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
    if (ok) { setDialog(''); setTab('overview'); }
  };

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

  const changeMembershipStatus = async (member: Member, status: Member['status']) => {
    if (status !== 'ACTIVE') {
      const revoke = status === 'REVOKED';
      const confirmed = await confirm({
        title: `${revoke ? 'Revoke' : 'Suspend'} membership for ${member.user.name || member.user.email}?`,
        description: member.user.email,
        consequences: [
          'They can no longer open documents through this organisation’s licences.',
          'You can reactivate the membership later if access should be restored.',
        ],
        confirmLabel: revoke ? 'Revoke membership' : 'Suspend membership',
        tone: revoke ? 'danger' : 'warning',
      });
      if (!confirmed) return;
    }
    await updateMember(member.userId, { status });
  };

  const addExistingMember = async () => {
    const ok = await run(async () => {
      if (!selectedId || !memberUserId) throw new Error('Select a registered viewer first.');
      await api(`/api/organizations/${selectedId}/members`, { method: 'POST', body: JSON.stringify({ userId: memberUserId, role: memberRole }) });
      setMemberUserId(''); setMemberRole('VIEWER'); await loadOrganizationDetails(selectedId);
    }, 'Existing viewer added to the organisation.');
    if (ok) setDialog('');
  };

  const sendInvitation = async () => {
    const email = inviteEmail.trim();
    if (!email || !selectedId) { setInviteFieldError('Enter a member email address.'); return; }
    setInviteFieldError('');
    const ok = await run(async () => {
      await api(`/api/organizations/${selectedId}/invitations`, { method: 'POST', body: JSON.stringify({ email, role: inviteRole }) });
      await loadOrganizationDetails(selectedId);
    }, 'Invitation email sent.');
    if (ok) { setInviteEmail(''); setInviteRole('VIEWER'); setDialog(''); }
  };

  const createLicence = async () => {
    const ok = await run(async () => {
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
      setLicenceVersion((value) => value + 1);
    }, 'Licence assigned. It covers all published documents linked to the selected variants.');
    if (ok) setDialog('');
  };

  const grantDocument = async () => {
    const ok = await run(async () => {
      if (!grantEntitlementId || !grantDocumentId) throw new Error('Select a licence and a document.');
      await api(`/api/organizations/${selectedId}/entitlements/${grantEntitlementId}/documents`, {
        method: 'POST',
        body: JSON.stringify({ documentId: grantDocumentId }),
      });
      setGrantDocumentId('');
      await loadOrganizationDetails(selectedId);
      setLicenceVersion((value) => value + 1);
    }, 'Document-level exception granted.');
    if (ok) setDialog('');
  };

  const removeDocumentGrant = (entitlementId: string, documentId: string) => run(async () => {
    await api(`/api/organizations/${selectedId}/entitlements/${entitlementId}/documents`, {
      method: 'DELETE',
      body: JSON.stringify({ documentId }),
    });
    await loadOrganizationDetails(selectedId);
    setLicenceVersion((value) => value + 1);
  }, 'Document-level exception removed.');

  const groupedVariants = useMemo(() => {
    const groups = new Map<string, Variant[]>();
    for (const variant of variants) {
      const key = `${variant.manufacturerName} · ${variant.modelName}`;
      groups.set(key, [...(groups.get(key) ?? []), variant]);
    }
    return [...groups.entries()];
  }, [variants]);

  const filteredOrganizations = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term ? organizations.filter((item) => `${item.name} ${item.slug}`.toLowerCase().includes(term)) : organizations;
  }, [organizations, query]);

  const manage = (id: string, next: (typeof TABS)[number]) => { setSelectedId(id); setTab(next); };
  const dialogError = dialog && error ? <Alert tone="danger" title="That could not be completed">{error}</Alert> : null;

  if (loading) return <Card><LoadingState label="Loading organisations…" rows={5} /></Card>;
  if (loadError) return <Card><ErrorState title="Organisations could not be loaded" message={loadError} onRetry={() => void loadInitial()} /></Card>;

  const createButton = <Button variant="primary" icon="plus" onClick={() => openDialog('create-org')}>Create organisation</Button>;
  const inOrganisation = tab !== 'all' && selectedOrganization;

  return (
    <div className={ui.stack}>
      {message && <Alert tone="success" onDismiss={() => setMessage('')}>{message}</Alert>}
      {error && !dialog && <Alert tone="danger" title="That could not be completed" onDismiss={() => setError('')}>{error}</Alert>}

      {!inOrganisation ? (
        <Card>
          <CardHeader title="All organisations" description="Select an organisation to manage its details, members, licences and history." actions={createButton} />
          {organizations.length === 0 ? (
            <EmptyState icon="building" title="No organisations yet" description="Create the first aviation customer. It needs an initial owner, who can be an existing verified account or a new invitee." action={createButton} />
          ) : (
            <>
              <div className={ui.cardBody} style={{ paddingBottom: 0 }}>
                <SearchInput value={query} onChange={setQuery} placeholder="Search organisations…" label="Search organisations" />
              </div>
              {filteredOrganizations.length === 0 ? (
                <EmptyState icon="search" title="No matching organisations" description="Try a different name." />
              ) : (
                <div className={ui.tableWrap} style={{ marginTop: 16 }}>
                  <table className={`${ui.table} ${ui.tableStack}`}>
                    <thead><tr><th scope="col">Organisation</th><th scope="col">Members</th><th scope="col">Licences</th><th scope="col"><span className={ui.srOnly}>Actions</span></th></tr></thead>
                    <tbody>
                      {filteredOrganizations.map((organization) => (
                        <tr key={organization.id}>
                          <td data-label="Organisation"><span className={ui.cellPrimary}>{organization.name}</span><small>{organization.slug}</small></td>
                          <td data-label="Members">{organization._count.memberships}</td>
                          <td data-label="Licences">{organization._count.entitlements}</td>
                          <td className={ui.cellActions}>
                            <div className={ui.row} style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                              <Button size="sm" onClick={() => manage(organization.id, 'overview')}>Manage organisation</Button>
                              <ActionMenu
                                label={`More actions for ${organization.name}`}
                                items={[
                                  { label: 'View members', icon: 'users', onSelect: () => manage(organization.id, 'members') },
                                  { label: 'Manage licences', icon: 'key', onSelect: () => manage(organization.id, 'licences') },
                                  { label: 'View licence history', icon: 'history', onSelect: () => manage(organization.id, 'activity') },
                                ]}
                              />
                            </div>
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
      ) : (
        <>
          <Card>
            <div className={ui.cardBody}>
              <div className={ui.rowBetween}>
                <div className={ui.row} style={{ gap: 14 }}>
                  <Button variant="ghost" size="sm" icon="chevronsLeft" onClick={() => setTab('all')}>All organisations</Button>
                  <div>
                    <div className={ui.cellPrimary} style={{ fontSize: 16 }}>{selectedOrganization.name}</div>
                    <div className={`${ui.small} ${ui.muted}`}>{selectedOrganization.slug} · {members.length} {members.length === 1 ? 'member' : 'members'} · {entitlements.length} {entitlements.length === 1 ? 'licence' : 'licences'}</div>
                  </div>
                </div>
                <div style={{ minWidth: 220 }}>
                  <label className={ui.srOnly} htmlFor="org-switcher">Switch organisation</label>
                  <select id="org-switcher" className={ui.select} value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                    {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name} ({organization.slug})</option>)}
                  </select>
                </div>
              </div>
            </div>
          </Card>

          <div>
            <Tabs
              idPrefix="org"
              label="Organisation sections"
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'overview', label: 'Overview', icon: 'building' },
                { value: 'members', label: 'Members & invitations', icon: 'users', count: members.length },
                { value: 'licences', label: 'Licences', icon: 'key', count: entitlements.length },
                { value: 'activity', label: 'Licence history', icon: 'history' },
              ]}
            />
            <TabPanel idPrefix="org" value={tab}>
              {tab === 'overview' && (
                <Card>
                  <CardHeader title="Organisation details" description="The name and URL slug identify this organisation across AcroReader." />
                  <CardBody>
                    <FormGrid>
                      <Field label="Organisation name"><input className={ui.input} value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} required /></Field>
                      <Field label="URL slug" hint="Lowercase letters, numbers and hyphens."><input className={ui.input} value={organizationSlug} onChange={(event) => setOrganizationSlug(toSlug(event.target.value))} required /></Field>
                      <Field label="Description" optional full><input className={ui.input} value={organizationDescription} onChange={(event) => setOrganizationDescription(event.target.value)} /></Field>
                    </FormGrid>
                  </CardBody>
                  <CardFooter>
                    <Button variant="primary" loading={busy} disabled={!organizationName.trim() || !organizationSlug.trim()} onClick={() => void updateOrganization()}>Save organisation details</Button>
                  </CardFooter>
                </Card>
              )}

              {tab === 'members' && (
                <div className={ui.stack}>
                  <Card>
                    <CardHeader
                      title="Members and roles"
                      description="Active members can read documents covered by the organisation’s licences."
                      actions={<><Button icon="users" onClick={() => openDialog('add-member')}>Add existing viewer</Button><Button variant="primary" icon="mail" onClick={() => openDialog('invite')}>Invite member</Button></>}
                    />
                    {members.length === 0 ? (
                      <EmptyState icon="users" title="No members yet" description="Add a registered viewer or send an invitation by email." />
                    ) : (
                      <div className={ui.tableWrap}>
                        <table className={`${ui.table} ${ui.tableStack}`}>
                          <thead><tr><th scope="col">Member</th><th scope="col">Role</th><th scope="col">Membership</th><th scope="col"><span className={ui.srOnly}>Actions</span></th></tr></thead>
                          <tbody>
                            {members.map((member) => (
                              <tr key={member.id}>
                                <td data-label="Member"><span className={ui.cellPrimary}>{member.user.name || 'Unnamed'}</span><small>{member.user.email}</small></td>
                                <td data-label="Role">
                                  <select className={`${ui.select} ${ui.selectInline}`} aria-label={`Role for ${member.user.email}`} value={member.role} disabled={busy} onChange={(event) => void updateMember(member.userId, { role: event.target.value })}>
                                    {(Object.keys(roleLabel) as Member['role'][]).map((role) => <option key={role} value={role}>{roleLabel[role]}</option>)}
                                  </select>
                                </td>
                                <td data-label="Membership"><Status status={membershipStatus(member.status)} /></td>
                                <td className={ui.cellActions}>
                                  <ActionMenu
                                    label={`Membership actions for ${member.user.email}`}
                                    disabled={busy}
                                    items={[
                                      { label: 'Reactivate membership', icon: 'restore', hidden: member.status === 'ACTIVE', onSelect: () => void changeMembershipStatus(member, 'ACTIVE') },
                                      { label: 'Suspend membership', icon: 'pause', hidden: member.status !== 'ACTIVE', onSelect: () => void changeMembershipStatus(member, 'SUSPENDED') },
                                      { label: 'Revoke membership', icon: 'xCircle', tone: 'danger', hidden: member.status === 'REVOKED', onSelect: () => void changeMembershipStatus(member, 'REVOKED') },
                                    ]}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>

                  <Card>
                    <CardHeader title="Invitations" description="Invitations last seven days. The recipient must sign in with the invited email address to accept." />
                    {invitationsError ? (
                      <CardBody><Alert tone="warning" title="Invitations could not be loaded">{invitationsError}</Alert></CardBody>
                    ) : invitations.length === 0 ? (
                      <EmptyState icon="mail" title="No invitations sent" description="Use Invite member to send the first one." />
                    ) : (
                      <div className={ui.tableWrap}>
                        <table className={`${ui.table} ${ui.tableStack}`}>
                          <thead><tr><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Sent</th><th scope="col">Expires</th></tr></thead>
                          <tbody>
                            {invitations.map((invitation) => {
                              const status = invitation.acceptedAt ? 'Accepted' : invitation.revokedAt ? 'Revoked' : new Date(invitation.expiresAt) <= new Date() ? 'Expired' : 'Pending';
                              return (
                                <tr key={invitation.id}>
                                  <td data-label="Email" className={ui.cellPrimary}>{invitation.email}</td>
                                  <td data-label="Role">{roleLabel[invitation.role]}</td>
                                  <td data-label="Status"><Status status={invitationStatus(status)} /></td>
                                  <td data-label="Sent">{formatDate(invitation.createdAt)}</td>
                                  <td data-label="Expires">{formatDate(invitation.expiresAt)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>
                </div>
              )}

              {tab === 'licences' && (
                <div className={ui.stack}>
                  <div className={ui.row}>
                    <Button variant="primary" icon="plus" onClick={() => openDialog('licence')}>Assign licence</Button>
                    <Button icon="star" disabled={activeEntitlements.length === 0} onClick={() => openDialog('exception')}>Add document exception</Button>
                    {activeEntitlements.length === 0 && <span className={`${ui.small} ${ui.muted}`}>Document exceptions need an active licence.</span>}
                  </div>
                  <LicenceOversight organizationId={selectedId} view="licences" version={licenceVersion} onRemoveException={removeDocumentGrant} />
                </div>
              )}

              {tab === 'activity' && (
                <LicenceOversight organizationId={selectedId} view="activity" version={licenceVersion} onRemoveException={removeDocumentGrant} />
              )}
            </TabPanel>
          </div>
        </>
      )}

      {/* Create organisation */}
      <Modal open={dialog === 'create-org'} onClose={() => setDialog('')} busy={busy} wide icon="building" tone="primary" title="Create organisation" description="Every organisation needs an initial owner. Invitations expire after seven days.">
        <div className={ui.stack}>
          {dialogError}
          <FormGrid>
            <Field label="Organisation name"><input className={ui.input} value={name} onChange={(event) => setName(event.target.value)} placeholder="Example Aviation Ltd" required /></Field>
            <Field label="URL slug" hint="Lowercase letters, numbers and hyphens."><input className={ui.input} value={slug} onChange={(event) => setSlug(toSlug(event.target.value))} placeholder="example-aviation" required /></Field>
            <Field label="Description" optional full><input className={ui.input} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Optional organisation details" /></Field>
          </FormGrid>
          <FormGrid>
            <Field label="Existing owner" optional hint="Choose a verified account, or leave empty to invite a new owner by email.">
              <select className={ui.select} value={ownerUserId} onChange={(event) => { setOwnerUserId(event.target.value); if (event.target.value) setOwnerEmail(''); }}>
                <option value="">Invite a new owner by email instead</option>
                {users.map((user) => <option key={user.id} value={user.id}>{user.name ? `${user.name} — ` : ''}{user.email}</option>)}
              </select>
            </Field>
            <Field label="First owner email" hint={ownerUserId ? 'Not needed: an existing owner is selected.' : 'An invitation is sent to this address.'}>
              <input className={ui.input} type="email" value={ownerEmail} disabled={Boolean(ownerUserId)} onChange={(event) => setOwnerEmail(event.target.value)} placeholder="owner@airline.com" />
            </Field>
          </FormGrid>
          <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setDialog('')} disabled={busy}>Cancel</Button>
            <Button variant="primary" loading={busy} disabled={!name.trim() || !slug.trim() || (!ownerUserId && !ownerEmail.trim())} onClick={() => void createOrganization()}>Create organisation</Button>
          </div>
        </div>
      </Modal>

      {/* Add existing viewer */}
      <Modal open={dialog === 'add-member'} onClose={() => setDialog('')} busy={busy} icon="users" tone="primary" title="Add an existing viewer" description="Select an active, verified account. The member is added immediately, without an email invitation.">
        <div className={ui.stack}>
          {dialogError}
          <FormGrid>
            <Field label="Registered viewer">
              <select className={ui.select} value={memberUserId} onChange={(event) => setMemberUserId(event.target.value)}>
                <option value="">Select a viewer</option>
                {users.filter((user) => !members.some((member) => member.userId === user.id && member.status === 'ACTIVE')).map((user) => <option key={user.id} value={user.id}>{user.name ? `${user.name} — ` : ''}{user.email}</option>)}
              </select>
            </Field>
            <Field label="Organisation role">
              <select className={ui.select} value={memberRole} onChange={(event) => setMemberRole(event.target.value as typeof memberRole)}>
                <option value="VIEWER">Viewer</option><option value="EDITOR">Editor</option><option value="ADMIN">Organisation admin</option>
              </select>
            </Field>
          </FormGrid>
          <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setDialog('')} disabled={busy}>Cancel</Button>
            <Button variant="primary" loading={busy} disabled={!memberUserId} onClick={() => void addExistingMember()}>Add member</Button>
          </div>
        </div>
      </Modal>

      {/* Invite member */}
      <Modal open={dialog === 'invite'} onClose={() => setDialog('')} busy={busy} icon="mail" tone="primary" title="Invite a member" description="Send a seven-day invitation. The recipient must sign in using the invited email address and accept it.">
        <div className={ui.stack}>
          {dialogError}
          <FormGrid>
            <Field label="Member email" error={inviteFieldError}>
              <input className={ui.input} type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="colleague@airline.com" />
            </Field>
            <Field label="Organisation role">
              <select className={ui.select} value={inviteRole} onChange={(event) => setInviteRole(event.target.value as typeof inviteRole)}>
                <option value="VIEWER">Viewer</option><option value="EDITOR">Editor</option><option value="ADMIN">Organisation admin</option>
              </select>
            </Field>
          </FormGrid>
          <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setDialog('')} disabled={busy}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={() => void sendInvitation()}>Send invitation</Button>
          </div>
        </div>
      </Modal>

      {/* Assign licence */}
      <Modal open={dialog === 'licence'} onClose={() => setDialog('')} busy={busy} wide icon="key" tone="primary" title="Assign licence" description="An aircraft licence automatically covers all published documents linked to its selected variants.">
        <div className={ui.stack}>
          {dialogError}
          <CheckField
            checked={documentOnly}
            onChange={(event) => { setDocumentOnly(event.target.checked); setSelectedVariants([]); }}
            label="Document-only licence"
            hint="A one-off exception with no aircraft-series access. Add the documents afterwards as exceptions."
          />
          {!documentOnly && (
            <FieldGroup legend="Aircraft variants" hint="Tick every variant this organisation is licensed for.">
              {groupedVariants.map(([group, items]) => (
                <div key={group} className={ui.stackSm}>
                  <strong>{group}</strong>
                  <div className={ui.checkGrid}>
                    {items.map((variant) => (
                      <CheckField key={variant.id} label={variant.name} checked={selectedVariants.includes(variant.id)}
                        onChange={(event) => setSelectedVariants((current) => event.target.checked ? [...current, variant.id] : current.filter((id) => id !== variant.id))} />
                    ))}
                  </div>
                </div>
              ))}
            </FieldGroup>
          )}
          <FormGrid>
            <Field label="Licence starts" optional hint="Leave empty to start immediately."><input className={ui.input} type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></Field>
            <Field label="Licence expires" optional hint="Leave empty for no expiry."><input className={ui.input} type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></Field>
          </FormGrid>
          <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setDialog('')} disabled={busy}>Cancel</Button>
            <Button variant="primary" loading={busy} disabled={!documentOnly && selectedVariants.length === 0} onClick={() => void createLicence()}>{documentOnly ? 'Assign document-only licence' : 'Assign aircraft licence'}</Button>
          </div>
        </div>
      </Modal>

      {/* Document exception */}
      <Modal open={dialog === 'exception'} onClose={() => setDialog('')} busy={busy} icon="star" tone="primary" title="Add a document exception" description="Use this when an organisation needs one specific document without the full aircraft-series licence.">
        <div className={ui.stack}>
          {dialogError}
          <FormGrid>
            <Field label="Active licence">
              <select className={ui.select} value={grantEntitlementId} onChange={(event) => setGrantEntitlementId(event.target.value)}>
                <option value="">Select licence</option>
                {activeEntitlements.map((item) => <option key={item.id} value={item.id}>{item.variants.map((variant) => variant.variant.name).join(', ') || 'Document-only licence'}{item.endsAt ? ` (expires ${formatDateTime(item.endsAt)})` : ''}</option>)}
              </select>
            </Field>
            <Field label="Document">
              <select className={ui.select} value={grantDocumentId} onChange={(event) => setGrantDocumentId(event.target.value)}>
                <option value="">Select document</option>
                {documents.map((document) => <option key={document.id} value={document.id}>{document.title}{document.referenceNumber ? ` — ${document.referenceNumber}` : ''}</option>)}
              </select>
            </Field>
          </FormGrid>
          <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setDialog('')} disabled={busy}>Cancel</Button>
            <Button variant="primary" loading={busy} disabled={!grantEntitlementId || !grantDocumentId} onClick={() => void grantDocument()}>Grant document access</Button>
          </div>
        </div>
      </Modal>
      {confirmDialog}
    </div>
  );
}
