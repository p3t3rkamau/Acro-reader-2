'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, Card, CardBody, CardHeader, CheckField, Field, FieldGroup, FormGrid, ui } from '@/components/admin/ui';

type VariantOption = { id: string; name: string };
type ModelOption = { id: string; name: string; variants: VariantOption[] };
type ManufacturerOption = { id: string; name: string; models: ModelOption[] };
type CategoryOption = { id: string; title: string; parentId: string | null; sortOrder: number; variantIds: string[] };
type CatalogueOptions = { manufacturers: ManufacturerOption[]; categories: CategoryOption[] };
type FolderOption = { id: string; label: string };
type PublicationStatus = 'DRAFT' | 'PUBLISHED';
type UploadMetadata = {
  variantIds: string[];
  categoryId: string;
  title: string;
  referenceNumber: string;
  revision: string;
  effectiveDate: string;
  publicationStatus: PublicationStatus;
  originalFileName: string;
};
type PendingRegistration = { pathname: string; metadata: UploadMetadata };
type UploadPhase = 'idle' | 'preparing' | 'uploading' | 'verifying' | 'registering';

function uploadToPrivateBlob(
  presignedUrl: string,
  file: File,
  onProgress: (percentage: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', presignedUrl);
    xhr.timeout = 15 * 60 * 1000;
    xhr.setRequestHeader('Content-Type', 'application/pdf');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error('Private Blob rejected the PDF upload. Check the store and upload URL configuration.'));
      }
    };
    xhr.onerror = () => reject(new Error('The connection to private Blob storage failed.'));
    xhr.ontimeout = () => reject(new Error('The upload timed out. Check the storage object before trying again.'));
    xhr.onabort = () => reject(new Error('The PDF upload was cancelled.'));
    xhr.send(file);
  });
}

function categoryAppliesToVariants(categoryId: string, categories: CategoryOption[], selectedVariantIds: string[]): boolean {
  if (!selectedVariantIds.length) return false;
  const byId = new Map(categories.map((category) => [category.id, category]));
  const visited = new Set<string>();
  let current = byId.get(categoryId);
  if (!current) return false;
  while (current) {
    if (visited.has(current.id)) return false;
    visited.add(current.id);
    if (current.variantIds.length && selectedVariantIds.some((id) => !current!.variantIds.includes(id))) return false;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return true;
}

function getDescendantFolders(
  categories: CategoryOption[],
  parentId: string,
  prefix = '',
  visited = new Set<string>(),
): FolderOption[] {
  if (visited.has(parentId)) return [];
  const nextVisited = new Set(visited);
  nextVisited.add(parentId);
  return categories
    .filter((category) => category.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .flatMap((category) => {
      const label = prefix ? `${prefix} / ${category.title}` : category.title;
      return [{ id: category.id, label }, ...getDescendantFolders(categories, category.id, label, nextVisited)];
    });
}

async function readJson(response: Response) {
  try { return await response.json(); }
  catch { throw new Error(`The server returned an unreadable response (HTTP ${response.status}).`); }
}

export default function UploadDocumentForm() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [options, setOptions] = useState<CatalogueOptions | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const [manufacturerId, setManufacturerId] = useState('');
  const [modelId, setModelId] = useState('');
  const [variantIds, setVariantIds] = useState<string[]>([]);
  const [departmentId, setDepartmentId] = useState('');
  const [folderId, setFolderId] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [pendingRegistration, setPendingRegistration] = useState<PendingRegistration | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ variants?: string; department?: string; file?: string }>({});

  useEffect(() => {
    let active = true;
    fetch('/api/admin/catalogue-options')
      .then(async (response) => {
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error ?? 'Could not load catalogue options.');
        return result as CatalogueOptions;
      })
      .then((result) => {
        if (!active) return;
        setOptions(result);
        setManufacturerId(result.manufacturers[0]?.id ?? '');
        setModelId(result.manufacturers[0]?.models[0]?.id ?? '');
        setDepartmentId(result.categories.find((category) => category.parentId === null)?.id ?? '');
      })
      .catch((cause) => {
        if (active) setOptionsError(cause instanceof Error ? cause.message : 'Could not load catalogue options.');
      })
      .finally(() => { if (active) setOptionsLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedManufacturer = options?.manufacturers.find((item) => item.id === manufacturerId);
  const models = selectedManufacturer?.models ?? [];
  const selectedModel = models.find((item) => item.id === modelId);
  const variants = selectedModel?.variants ?? [];
  const departments = useMemo(
    () => (options?.categories ?? []).filter((category) => category.parentId === null && categoryAppliesToVariants(category.id, options?.categories ?? [], variantIds)),
    [options, variantIds],
  );
  useEffect(() => {
    if (departmentId && !departments.some((department) => department.id === departmentId)) {
      setDepartmentId(departments[0]?.id ?? '');
      setFolderId('');
    }
  }, [departments, departmentId]);

  const folderOptions = useMemo(
    () => options && departmentId
      ? getDescendantFolders(options.categories, departmentId).filter((folder) => categoryAppliesToVariants(folder.id, options.categories, variantIds))
      : [],
    [options, departmentId, variantIds],
  );

  function handleManufacturerChange(nextId: string) {
    const nextManufacturer = options?.manufacturers.find((item) => item.id === nextId);
    setManufacturerId(nextId);
    setModelId(nextManufacturer?.models[0]?.id ?? '');
    setVariantIds([]);
  }
  function handleModelChange(nextId: string) {
    setModelId(nextId);
    setVariantIds([]);
  }
  function toggleVariant(id: string, checked: boolean) {
    setVariantIds((current) => checked ? [...current, id] : current.filter((item) => item !== id));
  }

  async function registerUploadedFile(pending: PendingRegistration) {
    setPhase('registering');
    setError('');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 90_000);
    try {
      const response = await fetch('/api/admin/documents/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...pending.metadata, pathname: pending.pathname }),
        signal: controller.signal,
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error ?? 'The PDF uploaded, but its catalogue record could not be saved.');
      setPendingRegistration(null);
      formRef.current?.reset();
      if (fileRef.current) fileRef.current.value = '';
      setVariantIds([]);
      setFolderId('');
      setMessage(
        pending.metadata.publicationStatus === 'DRAFT'
          ? 'PDF saved as a draft. It is stored privately and is not visible in the public catalogue.'
          : 'PDF published successfully and added to the public catalogue.',
      );
      setPhase('idle');
      setProgress(100);
      router.refresh();
      return true;
    } catch (cause) {
      const timedOut = cause instanceof DOMException && cause.name === 'AbortError';
      setError(timedOut
        ? 'The PDF is safely uploaded to private storage, but catalogue registration timed out. Retry registration below — the PDF will not upload again.'
        : cause instanceof Error
          ? cause.message
          : 'The PDF is uploaded, but catalogue registration failed. Retry registration; the file will not upload again.');
      setPhase('idle');
      return false;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setMessage('');
    setProgress(0);

    // If a previous registration failed or timed out, retry the same pathname.
    // The server registration is idempotent, so this cannot create a duplicate revision.
    if (pendingRegistration) {
      setBusy(true);
      await registerUploadedFile(pendingRegistration);
      setBusy(false);
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const publicationStatus: PublicationStatus = submitter?.value === 'DRAFT' ? 'DRAFT' : 'PUBLISHED';
    const file = fileRef.current?.files?.[0];

    const problems: typeof fieldErrors = {};
    if (!variantIds.length) problems.variants = 'Select at least one aircraft variant.';
    if (!departmentId) problems.department = 'Create or select a document department first.';
    if (!file || !file.name.toLowerCase().endsWith('.pdf')) problems.file = 'Choose a valid PDF file.';
    if (Object.keys(problems).length) { setFieldErrors(problems); return; }
    if (!file) return;

    const metadata: UploadMetadata = {
      variantIds,
      categoryId: folderId || departmentId,
      title: String(form.get('title') ?? '').trim(),
      referenceNumber: String(form.get('referenceNumber') ?? '').trim(),
      revision: String(form.get('revision') ?? '').trim(),
      effectiveDate: String(form.get('effectiveDate') ?? ''),
      publicationStatus,
      originalFileName: file.name,
    };

    setBusy(true);
    setPhase('preparing');
    try {
      const uploadPlanResponse = await fetch('/api/admin/blob-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata, fileSize: file.size }),
      });
      const uploadPlan = await readJson(uploadPlanResponse);
      if (!uploadPlanResponse.ok) throw new Error(uploadPlan.error ?? 'Could not prepare the private PDF upload.');

      setPhase('uploading');
      await uploadToPrivateBlob(uploadPlan.presignedUrl, file, setProgress);

      const pending = { pathname: uploadPlan.pathname as string, metadata };
      setPendingRegistration(pending);
      setPhase('verifying');
      await registerUploadedFile(pending);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The PDF upload failed.');
      setPhase('idle');
    } finally {
      setBusy(false);
    }
  }

  const isLocked = busy || !!pendingRegistration;
  const phaseLabel: Record<UploadPhase, string> = {
    idle: '',
    preparing: 'Preparing secure upload…',
    uploading: `Uploading PDF to private storage… ${progress}%`,
    verifying: 'Upload complete. Verifying the private PDF…',
    registering: 'Saving document details and revision in the catalogue…',
  };

  const disabledSubmit = busy || optionsLoading || !options || !!optionsError;

  return (
    <form ref={formRef} onSubmit={handleSubmit} className={ui.stack}>
      {optionsLoading && <Alert tone="info">Loading aircraft and document folders…</Alert>}
      {optionsError && <Alert tone="danger" title="Catalogue options could not be loaded">{optionsError}</Alert>}

      <Card>
        <CardHeader title="1. Aircraft applicability" description="One PDF and revision history can appear in several aircraft folders. Select every variant the document covers." />
        <CardBody>
          <div className={ui.stack}>
            <FormGrid>
              <Field label="Manufacturer">
                <select className={ui.select} value={manufacturerId} onChange={(event) => handleManufacturerChange(event.target.value)} required disabled={!options || isLocked}>
                  <option value="">Select manufacturer</option>
                  {options?.manufacturers.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
                </select>
              </Field>
              <Field label="Aircraft model">
                <select className={ui.select} value={modelId} onChange={(event) => handleModelChange(event.target.value)} required disabled={!models.length || isLocked}>
                  <option value="">Select model</option>
                  {models.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
                </select>
              </Field>
            </FormGrid>
            <FieldGroup legend="Aircraft variants" hint="Tick each series this document applies to." error={fieldErrors.variants}>
              {variants.length ? (
                <div className={ui.checkGrid}>
                  {variants.map((variant) => (
                    <CheckField key={variant.id} label={variant.name} name="variantIds" value={variant.id} checked={variantIds.includes(variant.id)}
                      onChange={(event) => toggleVariant(variant.id, event.target.checked)} disabled={isLocked} />
                  ))}
                </div>
              ) : <p className={ui.hint}>No active variants exist for this model yet. Add one under Aircraft hierarchy.</p>}
            </FieldGroup>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="2. Where it is filed" description="Choose a department and folder that apply to every selected aircraft variant." />
        <CardBody>
          <FormGrid>
            <Field label="Department" error={fieldErrors.department}>
              <select className={ui.select} value={departmentId} onChange={(event) => { setDepartmentId(event.target.value); setFolderId(''); }}
                required disabled={!departments.length || !variantIds.length || isLocked}>
                <option value="">Select department</option>
                {departments.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
              </select>
            </Field>
            <Field label="Folder" optional hint="Leave on department root to file it directly in the department.">
              <select className={ui.select} value={folderId} onChange={(event) => setFolderId(event.target.value)} disabled={!departmentId || !variantIds.length || isLocked}>
                <option value="">Use department root</option>
                {folderOptions.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
              </select>
            </Field>
          </FormGrid>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="3. Document details" />
        <CardBody>
          <FormGrid>
            <Field label="Document title" full>
              <input className={ui.input} name="title" placeholder="e.g. Dash 8 Q400 Quick Reference Handbook" minLength={2} maxLength={180} required disabled={isLocked} />
            </Field>
            <Field label="Publication / reference number" optional>
              <input className={ui.input} name="referenceNumber" placeholder="e.g. PSM 1-84-1" maxLength={120} disabled={isLocked} />
            </Field>
            <Field label="Revision">
              <input className={ui.input} name="revision" placeholder="e.g. Rev 12" maxLength={40} required disabled={isLocked} />
            </Field>
            <Field label="Effective date">
              <input className={ui.input} name="effectiveDate" type="date" required disabled={isLocked} />
            </Field>
          </FormGrid>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="4. PDF file" description="Files upload directly to private storage. Maximum file size: 5 GB." />
        <CardBody>
          <Field label="PDF document" error={fieldErrors.file}>
            <input ref={fileRef} className={ui.fileDrop} name="file" type="file" accept="application/pdf,.pdf" required disabled={isLocked} />
          </Field>
        </CardBody>
      </Card>

      {busy && (
        <div className={ui.stackSm}>
          <div className={ui.progress} role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={phase === 'uploading' ? progress : undefined}>
            <span style={{ width: (phase === 'uploading' ? progress : phase === 'preparing' ? 3 : 100) + '%' }} />
          </div>
          <p className={ui.muted} role="status" style={{ margin: 0 }}>{phaseLabel[phase]}</p>
        </div>
      )}
      {pendingRegistration && !busy && (
        <Alert tone="warning" title="Upload finished, catalogue record not confirmed">
          The PDF is already uploaded privately, but its catalogue record is not confirmed yet. Retry registration below. The file will not be uploaded again.
        </Alert>
      )}
      {error && <Alert tone="danger" title="The document could not be saved">{error}</Alert>}
      {message && <Alert tone="success" title="Upload complete">{message}</Alert>}

      <div className={ui.formActions}>
        {pendingRegistration ? (
          <Button type="submit" variant="primary" loading={busy}>Retry catalogue registration</Button>
        ) : (
          <>
            <Button type="submit" variant="secondary" name="publicationStatus" value="DRAFT" disabled={disabledSubmit}>
              {busy ? 'Please wait…' : 'Save as draft'}
            </Button>
            <Button type="submit" variant="primary" name="publicationStatus" value="PUBLISHED" disabled={disabledSubmit}>
              {busy ? 'Please wait…' : 'Publish document'}
            </Button>
          </>
        )}
        {!pendingRegistration && <span className={`${ui.small} ${ui.muted}`}>Drafts are stored privately and are not visible to viewers until published.</span>}
      </div>
    </form>
  );
}
