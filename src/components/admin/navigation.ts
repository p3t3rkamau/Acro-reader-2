import type { IconName } from './ui/icons';

/**
 * Single source of truth for administration navigation.
 * Every href is an existing route; `?tab=` values only switch views inside a page.
 */
export type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: IconName;
  path: string;
  /** Tab values (in the `tab` query parameter) for which this item is the active one. */
  tabs?: string[];
};
export type NavGroup = { label: string; items: NavItem[] };

/** Tab used by a page when the `tab` query parameter is absent. */
export const defaultTabs: Record<string, string> = {
  '/admin/organizations': 'all',
  '/admin/catalogue': 'aircraft',
};

export const navGroups: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ key: 'dashboard', label: 'Dashboard', href: '/admin', icon: 'dashboard', path: '/admin' }],
  },
  {
    label: 'Organisations',
    items: [
      { key: 'organisations', label: 'All organisations', href: '/admin/organizations', icon: 'building', path: '/admin/organizations', tabs: ['all', 'overview'] },
      { key: 'members', label: 'Members & invitations', href: '/admin/organizations?tab=members', icon: 'mail', path: '/admin/organizations', tabs: ['members'] },
    ],
  },
  {
    label: 'Aircraft & catalogue',
    items: [
      { key: 'aircraft', label: 'Aircraft hierarchy', href: '/admin/catalogue', icon: 'plane', path: '/admin/catalogue', tabs: ['aircraft'] },
      { key: 'folders', label: 'Document folders', href: '/admin/catalogue?tab=folders', icon: 'folder', path: '/admin/catalogue', tabs: ['folders'] },
      { key: 'documents', label: 'Documents & revisions', href: '/admin/documents', icon: 'file', path: '/admin/documents' },
      { key: 'upload', label: 'Upload document', href: '/admin/upload', icon: 'upload', path: '/admin/upload' },
    ],
  },
  {
    label: 'Licensing & access',
    items: [
      { key: 'licences', label: 'Organisation licences', href: '/admin/organizations?tab=licences', icon: 'key', path: '/admin/organizations', tabs: ['licences'] },
      { key: 'licence-history', label: 'Licence history', href: '/admin/organizations?tab=activity', icon: 'history', path: '/admin/organizations', tabs: ['activity'] },
      { key: 'trial-links', label: 'Trial document links', href: '/admin/trial-links', icon: 'external', path: '/admin/trial-links' },
      { key: 'viewers', label: 'Viewer accounts', href: '/admin/viewers', icon: 'userCheck', path: '/admin/viewers' },
    ],
  },
  {
    label: 'System',
    items: [{ key: 'audit', label: 'Audit logs', href: '/admin/audit', icon: 'clipboard', path: '/admin/audit' }],
  },
];

export function findActiveItem(pathname: string, tab: string | null): { group: NavGroup; item: NavItem } | null {
  const normalised = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  const effectiveTab = tab ?? defaultTabs[normalised] ?? null;
  for (const group of navGroups) {
    for (const item of group.items) {
      const pathMatches = item.path === '/admin' ? normalised === '/admin' : normalised === item.path || normalised.startsWith(`${item.path}/`);
      if (!pathMatches) continue;
      if (item.tabs && (!effectiveTab || !item.tabs.includes(effectiveTab))) continue;
      return { group, item };
    }
  }
  return null;
}
