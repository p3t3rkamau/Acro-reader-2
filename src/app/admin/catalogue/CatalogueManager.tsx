'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ActionMenu, Alert, Button, Card, CardHeader, EmptyState, ErrorState, Field, FormGrid, Icon, LoadingState, Modal,
  StatusBadge, TabPanel, Tabs, ui, useConfirm, type IconName,
} from '@/components/admin/ui';
import { useTabParam } from '@/components/admin/useTabParam';

type Variant = { id: string; name: string; slug: string; sortOrder: number; isActive: boolean };
type Model = { id: string; name: string; slug: string; sortOrder: number; isActive: boolean; variants: Variant[] };
type Manufacturer = { id: string; name: string; slug: string; sortOrder: number; isActive: boolean; models: Model[] };
type Category = { id: string; title: string; slug: string; parentId: string | null; description: string | null; sortOrder: number; isActive: boolean; variantIds: string[] };
type Data = { manufacturers: Manufacturer[]; categories: Category[] };
type EntityType = 'manufacturer' | 'model' | 'variant' | 'category';
type Item = { id: string; name?: string; title?: string; sortOrder: number; isActive: boolean; variantIds?: string[] };
type AddTarget = { type: EntityType; manufacturerId?: string; modelId?: string; parentId?: string };
type EditTarget = { type: EntityType; item: Item };

const typeLabel: Record<EntityType, string> = { manufacturer: 'manufacturer', model: 'aircraft model', variant: 'aircraft variant', category: 'folder' };
const TABS = ['aircraft', 'folders'] as const;

function TreeRow({ depth, icon, name, sub, isActive, sortOrder, menu }: {
  depth: number; icon: IconName; name: string; sub?: string; isActive: boolean; sortOrder: number; menu: ReactNode;
}) {
  return (
    <div className={ui.treeRow} style={{ paddingLeft: 20 + depth * 28 }} role="listitem">
      <span className={ui.treeIcon} aria-hidden><Icon name={icon} /></span>
      <div className={ui.treeMain}>
        <span className={ui.cellPrimary} style={isActive ? undefined : { color: 'var(--ar-text-muted)' }}>{name}</span>
        {sub && <span className={ui.cellSub}>{sub}</span>}
      </div>
      {!isActive && <StatusBadge tone="neutral" icon="pause">Inactive</StatusBadge>}
      <span className={`${ui.small} ${ui.muted} ${ui.treeOrder}`}>Order {sortOrder}</span>
      {menu}
    </div>
  );
}

export default function CatalogueManager() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [add, setAdd] = useState<AddTarget | null>(null);
  const [edit, setEdit] = useState<EditTarget | null>(null);
  const [tab, setTab] = useTabParam(TABS, 'aircraft');
  const { confirm, dialog } = useConfirm();

  const fetchData = useCallback(async () => {
    const response = await fetch('/api/admin/catalogue');
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? 'Could not load catalogue data.');
    return result as Data;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setData(await fetchData());
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Could not load catalogue data.');
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => { void load(); }, [load]);

  const allModels = useMemo(
    () => data?.manufacturers.flatMap((manufacturer) => manufacturer.models.map((model) => ({
      ...model,
      manufacturerName: manufacturer.name,
      manufacturerId: manufacturer.id,
    }))) ?? [],
    [data],
  );

  // Folders are shown as a tree (children grouped under their parent) instead of a flat list.
  const folderTree = useMemo(() => {
    const categories = data?.categories ?? [];
    const ids = new Set(categories.map((category) => category.id));
    const children = new Map<string | null, Category[]>();
    for (const category of categories) {
      const parent = category.parentId && ids.has(category.parentId) ? category.parentId : null;
      children.set(parent, [...(children.get(parent) ?? []), category]);
    }
    const sorter = (a: Category, b: Category) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title);
    const rows: Array<{ category: Category; depth: number }> = [];
    const visit = (parent: string | null, depth: number, seen: Set<string>) => {
      for (const category of (children.get(parent) ?? []).sort(sorter)) {
        if (seen.has(category.id)) continue;
        rows.push({ category, depth });
        visit(category.id, depth + 1, new Set(seen).add(category.id));
      }
    };
    visit(null, 0, new Set());
    return rows;
  }, [data]);

  const allVariants = useMemo(() => allModels.flatMap((model) => model.variants.map((variant) => ({
    ...variant,
    modelName: model.name,
    manufacturerName: model.manufacturerName,
  }))), [allModels]);

  const categoryDepth = useMemo(() => {
    const byId = new Map((data?.categories ?? []).map((category) => [category.id, category]));
    return (category: Category) => {
      let depth = 0;
      let parentId = category.parentId;
      const seen = new Set<string>([category.id]);
      while (parentId && byId.has(parentId) && !seen.has(parentId)) {
        seen.add(parentId);
        depth += 1;
        parentId = byId.get(parentId)?.parentId ?? null;
      }
      return depth;
    };
  }, [data]);

  async function request(url: string, method: 'POST' | 'PATCH' | 'DELETE', body: unknown): Promise<boolean> {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'The catalogue update failed.');
      setData(await fetchData());
      setMessage('Catalogue updated successfully.');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The catalogue update failed.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>, type: EntityType) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    let body: Record<string, unknown>;

    if (type === 'manufacturer') {
      body = { type, name: form.get('name'), sortOrder: Number(form.get('sortOrder') ?? 0) };
    } else if (type === 'model') {
      body = { type, manufacturerId: form.get('manufacturerId'), name: form.get('name'), sortOrder: Number(form.get('sortOrder') ?? 0) };
    } else if (type === 'variant') {
      body = { type, modelId: form.get('modelId'), name: form.get('name'), sortOrder: Number(form.get('sortOrder') ?? 0) };
    } else {
      body = {
        type,
        parentId: form.get('parentId') ? String(form.get('parentId')) : null,
        title: form.get('title'),
        description: form.get('description'),
        sortOrder: Number(form.get('sortOrder') ?? 0),
        variantIds: form.getAll('variantIds').map(String),
      };
    }

    const saved = await request('/api/admin/catalogue', 'POST', body);
    if (saved) { formElement.reset(); setAdd(null); }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit) return;
    const form = new FormData(event.currentTarget);
    const sortOrder = Number(form.get('sortOrder') ?? 0);
    const values = edit.type === 'category'
      ? { title: String(form.get('title') ?? '').trim(), sortOrder, variantIds: form.getAll('variantIds').map(String) }
      : { name: String(form.get('name') ?? '').trim(), sortOrder };
    const saved = await request('/api/admin/catalogue', 'PATCH', { type: edit.type, id: edit.item.id, ...values });
    if (saved) setEdit(null);
  }

  async function toggle(type: EntityType, item: Item) {
    const label = item.name ?? item.title ?? typeLabel[type];
    if (item.isActive) {
      const confirmed = await confirm({
        title: `Deactivate ${label}?`,
        description: `This ${typeLabel[type]} will be hidden from new selections.`,
        consequences: [
          'Existing documents and their history are preserved.',
          'You can reactivate it at any time.',
        ],
        confirmLabel: `Deactivate ${typeLabel[type]}`,
        tone: 'danger',
      });
      if (!confirmed) return;
      await request('/api/admin/catalogue', 'DELETE', { type, id: item.id });
    } else {
      await request('/api/admin/catalogue', 'PATCH', { type, id: item.id, isActive: true });
    }
  }

  function openAdd(target: AddTarget) { setError(''); setMessage(''); setAdd(target); }
  function openEdit(target: EditTarget) { setError(''); setMessage(''); setEdit(target); }
  const modalOpen = Boolean(add || edit);

  const actionsFor = (type: EntityType, item: Item, extras: Array<{ label: string; icon: IconName; onSelect: () => void }> = []) => (
    <ActionMenu
      label={`Actions for ${item.name ?? item.title}`}
      disabled={busy}
      items={[
        { label: 'Rename or change order', icon: 'edit', onSelect: () => openEdit({ type, item }) },
        ...extras,
        { type: 'divider' },
        { label: `Deactivate ${typeLabel[type]}`, icon: 'pause', tone: 'danger', hidden: !item.isActive, onSelect: () => void toggle(type, item) },
        { label: `Reactivate ${typeLabel[type]}`, icon: 'restore', hidden: item.isActive, onSelect: () => void toggle(type, item) },
      ]}
    />
  );

  if (loading && !data) return <Card><LoadingState label="Loading catalogue…" rows={5} /></Card>;
  if (!data) return <Card><ErrorState title="The catalogue could not be loaded" message={loadError || 'Catalogue management is unavailable.'} onRetry={() => void load()} /></Card>;

  const variantCount = allModels.reduce((total, model) => total + model.variants.length, 0);

  return (
    <div className={ui.stack}>
      {message && !modalOpen && <Alert tone="success" onDismiss={() => setMessage('')}>{message}</Alert>}
      {error && !modalOpen && <Alert tone="danger" title="The catalogue could not be updated" onDismiss={() => setError('')}>{error}</Alert>}

      <div>
        <Tabs
          idPrefix="catalogue"
          label="Catalogue sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'aircraft', label: 'Aircraft hierarchy', icon: 'plane', count: data.manufacturers.length },
            { value: 'folders', label: 'Document folders', icon: 'folder', count: data.categories.length },
          ]}
        />
        <TabPanel idPrefix="catalogue" value={tab}>
          {tab === 'aircraft' ? (
            <Card>
              <CardHeader
                title="Manufacturers, models and variants"
                description={`${data.manufacturers.length} manufacturers · ${allModels.length} models · ${variantCount} variants. Add each level in order: manufacturer, then model, then variant.`}
                actions={<Button variant="primary" icon="plus" onClick={() => openAdd({ type: 'manufacturer' })}>Add manufacturer</Button>}
              />
              {data.manufacturers.length === 0 ? (
                <EmptyState icon="plane" title="No manufacturers yet" description="Start by adding the first aircraft manufacturer, then add its models and variants." action={<Button variant="primary" icon="plus" onClick={() => openAdd({ type: 'manufacturer' })}>Add manufacturer</Button>} />
              ) : (
                <div role="list">
                  {data.manufacturers.map((manufacturer) => (
                    <div key={manufacturer.id} className={ui.treeGroup}>
                      <TreeRow
                        depth={0} icon="building" name={manufacturer.name} isActive={manufacturer.isActive} sortOrder={manufacturer.sortOrder}
                        sub={`${manufacturer.models.length} ${manufacturer.models.length === 1 ? 'model' : 'models'}`}
                        menu={actionsFor('manufacturer', manufacturer, [{ label: 'Add aircraft model', icon: 'plus', onSelect: () => openAdd({ type: 'model', manufacturerId: manufacturer.id }) }])}
                      />
                      {manufacturer.models.map((model) => (
                        <div key={model.id}>
                          <TreeRow
                            depth={1} icon="plane" name={model.name} isActive={model.isActive} sortOrder={model.sortOrder}
                            sub={`${model.variants.length} ${model.variants.length === 1 ? 'variant' : 'variants'}`}
                            menu={actionsFor('model', model, [{ label: 'Add variant', icon: 'plus', onSelect: () => openAdd({ type: 'variant', modelId: model.id }) }])}
                          />
                          {model.variants.map((variant) => (
                            <TreeRow key={variant.id} depth={2} icon="layers" name={variant.name} isActive={variant.isActive} sortOrder={variant.sortOrder} menu={actionsFor('variant', variant)} />
                          ))}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ) : (
            <Card>
              <CardHeader
                title="Departments and folders"
                description="Create a top-level department first, then add folders inside it. Documents are filed in a department or one of its folders."
                actions={<Button variant="primary" icon="plus" onClick={() => openAdd({ type: 'category' })}>Add department or folder</Button>}
              />
              {folderTree.length === 0 ? (
                <EmptyState icon="folder" title="No folders yet" description="Add a department such as Flight Operations or Maintenance to start organising documents." action={<Button variant="primary" icon="plus" onClick={() => openAdd({ type: 'category' })}>Add department</Button>} />
              ) : (
                <div role="list">
                  {folderTree.map(({ category, depth }) => (
                    <TreeRow
                      key={category.id}
                      depth={Math.min(depth, 5)}
                      icon="folder"
                      name={category.title}
                      sub={[
                        category.description || (depth === 0 ? 'Department' : 'Folder'),
                        category.variantIds.length
                          ? allVariants.filter((variant) => category.variantIds.includes(variant.id)).map((variant) => variant.name).join(', ')
                          : 'Shared · all aircraft',
                      ].filter(Boolean).join(' · ')}
                      isActive={category.isActive}
                      sortOrder={category.sortOrder}
                      menu={actionsFor('category', { id: category.id, title: category.title, sortOrder: category.sortOrder, isActive: category.isActive, variantIds: category.variantIds }, [{ label: 'Add folder inside', icon: 'plus', onSelect: () => openAdd({ type: 'category', parentId: category.id }) }])}
                    />
                  ))}
                </div>
              )}
            </Card>
          )}
        </TabPanel>
      </div>

      {/* Add dialog */}
      <Modal
        open={Boolean(add)}
        onClose={() => setAdd(null)}
        busy={busy}
        tone="primary"
        icon="plus"
        title={add ? `Add ${add.type === 'category' ? 'department or folder' : typeLabel[add.type]}` : ''}
        description={add?.type === 'category' ? 'Choose a parent to create a folder inside it, or leave it empty for a top-level department.' : 'Deactivating it later hides it from new selections without deleting history.'}
      >
        {add && (
          <form className={ui.stack} onSubmit={(event) => create(event, add.type)}>
            {error && <Alert tone="danger" title="The catalogue could not be updated">{error}</Alert>}
            <FormGrid>
              {add.type === 'model' && (
                <Field label="Manufacturer" full>
                  <select className={ui.select} name="manufacturerId" required defaultValue={add.manufacturerId ?? ''}>
                    <option value="" disabled>Select manufacturer</option>
                    {data.manufacturers.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </Field>
              )}
              {add.type === 'variant' && (
                <Field label="Aircraft model" full>
                  <select className={ui.select} name="modelId" required defaultValue={add.modelId ?? ''}>
                    <option value="" disabled>Select model</option>
                    {allModels.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.manufacturerName} / {item.name}</option>)}
                  </select>
                </Field>
              )}
              {add.type === 'category' && (
                <Field label="Parent folder" optional full hint="Leave empty to create a top-level department.">
                  <select className={ui.select} name="parentId" defaultValue={add.parentId ?? ''}>
                    <option value="">Top-level department</option>
                    {data.categories.filter((item) => item.isActive).map((item) => (
                      <option key={item.id} value={item.id}>{'— '.repeat(categoryDepth(item) + 1)}{item.title}</option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label={add.type === 'category' ? 'Folder name' : add.type === 'manufacturer' ? 'Manufacturer name' : add.type === 'model' ? 'Model name' : 'Variant name'}>
                <input className={ui.input} name={add.type === 'category' ? 'title' : 'name'} placeholder={add.type === 'manufacturer' ? 'e.g. Boeing' : add.type === 'model' ? 'e.g. Dash 8' : add.type === 'variant' ? 'e.g. Dash 8-400' : 'e.g. QRH'} required />
              </Field>
              <Field label="Display order" hint="Lower numbers appear first.">
                <input className={ui.input} name="sortOrder" type="number" min="0" defaultValue="0" />
              </Field>
              {add.type === 'category' && (
                <>
                  <Field label="Aircraft applicability" optional full hint="Leave every box unticked to make this department or folder shared across all aircraft variants.">
                    <div className={ui.checkGrid}>
                      {allVariants.map((variant) => (
                        <label key={variant.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input type="checkbox" name="variantIds" value={variant.id} />
                          <span>{variant.manufacturerName} / {variant.modelName} / {variant.name}</span>
                        </label>
                      ))}
                    </div>
                  </Field>
                  <Field label="Description" optional full><input className={ui.input} name="description" placeholder="Optional description" /></Field>
                </>
              )}
            </FormGrid>
            <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
              <Button onClick={() => setAdd(null)} disabled={busy}>Cancel</Button>
              <Button type="submit" variant="primary" loading={busy}>Add {add.type === 'category' ? 'folder' : typeLabel[add.type]}</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit dialog */}
      <Modal
        open={Boolean(edit)}
        onClose={() => setEdit(null)}
        busy={busy}
        tone="primary"
        icon="edit"
        title={edit ? `Edit ${typeLabel[edit.type]}` : ''}
        description="Changing the name does not affect documents that already use it."
      >
        {edit && (
          <form className={ui.stack} onSubmit={saveEdit}>
            {error && <Alert tone="danger" title="The catalogue could not be updated">{error}</Alert>}
            <FormGrid>
              <Field label={edit.type === 'category' ? 'Folder or department name' : 'Name'}>
                <input className={ui.input} name={edit.type === 'category' ? 'title' : 'name'} defaultValue={edit.type === 'category' ? edit.item.title : edit.item.name} required />
              </Field>
              <Field label="Display order" hint="Lower numbers appear first.">
                <input className={ui.input} name="sortOrder" type="number" min="0" max="10000" defaultValue={edit.item.sortOrder} required />
              </Field>
              {edit.type === 'category' && (
                <Field label="Aircraft applicability" optional full hint="Leave every box unticked to share this folder across all aircraft variants.">
                  <div className={ui.checkGrid}>
                    {allVariants.map((variant) => (
                      <label key={variant.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" name="variantIds" value={variant.id} defaultChecked={edit.item.variantIds?.includes(variant.id) ?? false} />
                        <span>{variant.manufacturerName} / {variant.modelName} / {variant.name}</span>
                      </label>
                    ))}
                  </div>
                </Field>
              )}
            </FormGrid>
            <div className={ui.formActions} style={{ justifyContent: 'flex-end' }}>
              <Button onClick={() => setEdit(null)} disabled={busy}>Cancel</Button>
              <Button type="submit" variant="primary" loading={busy}>Save changes</Button>
            </div>
          </form>
        )}
      </Modal>
      {dialog}
    </div>
  );
}
