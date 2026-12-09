'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useId } from 'react';
import { Icon } from '@/components/admin/ui';
import type { OrganizationOption } from './libraryIndex';
import styles from './DocumentLibrary.module.scss';

/** Chooses which organisation's licensed documents the library shows (keeps the existing ?organizationId= behaviour). */
export default function OrganizationSwitcher({ organizations, selectedId, selectedName }: {
  organizations: OrganizationOption[]; selectedId?: string; selectedName?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  if (organizations.length === 0) return null;

  return (
    <div className={styles.orgBar}>
      <Icon name="building" />
      <label htmlFor={id}>Viewing documents for</label>
      <select
        id={id}
        className={styles.orgSelect}
        value={selectedId ?? ''}
        onChange={(event) => router.push(event.target.value ? `${pathname}?organizationId=${encodeURIComponent(event.target.value)}` : pathname)}
      >
        {!selectedId && <option value="">{selectedName ?? 'Default view'}</option>}
        {selectedId && <option value="">Default view</option>}
        {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
      </select>
    </div>
  );
}
