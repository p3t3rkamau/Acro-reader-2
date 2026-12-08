import type { ReactNode } from 'react';
import AdminFrame from './AdminFrame';
import { PageHeader } from './ui';

/**
 * Shared layout for every administration page: navigation, breadcrumbs, page header, content.
 * The active navigation item is derived from the URL, so pages only supply their own heading.
 */
export default function AdminShell({
  title,
  description,
  email,
  actions,
  children,
}: {
  /** Accepted so existing pages keep compiling; the active item is derived from the URL. */
  active?: string;
  /** Accepted for older pages; no longer displayed. */
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  email?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AdminFrame email={email}>
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </AdminFrame>
  );
}
