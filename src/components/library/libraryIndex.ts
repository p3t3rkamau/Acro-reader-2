import type { LibraryDocument, LibraryFolder } from '@/data/documentLibrary';

/** Organisation shown in the library's "viewing as" selector. */
export type OrganizationOption = { id: string; name: string };

/** Keeps the selected organisation when navigating between library pages. */
export const withOrganization = (href: string, organizationId?: string) =>
  organizationId ? `${href}${href.includes('?') ? '&' : '?'}organizationId=${encodeURIComponent(organizationId)}` : href;

/** Same URL the library has always used to open a published PDF in the reader. */
export const readerHref = (doc: LibraryDocument) => (doc.fileUrl ? `/reader?url=${encodeURIComponent(doc.fileUrl)}` : null);

/** Number of distinct documents anywhere beneath a folder (a document filed in several variants counts once). */
export function countDocuments(folder: LibraryFolder) {
  const ids = new Set<string>();
  const visit = (node: LibraryFolder) => {
    node.documents?.forEach((doc) => ids.add(doc.id));
    node.folders?.forEach(visit);
  };
  visit(folder);
  return ids.size;
}

export type SearchEntry = {
  key: string;
  kind: 'folder' | 'document';
  title: string;
  reference?: string;
  detail: string;
  /** Folder trail, e.g. "Dash 8 › Dash 8-400". */
  trail: string;
  href: string;
  status?: LibraryDocument['status'];
};

/** Flattens the library into a searchable list. Built on the server from data the page already loads. */
export function buildSearchIndex(root: LibraryFolder, organizationId?: string): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const seenDocuments = new Set<string>();
  const visit = (folder: LibraryFolder, slugs: string[], titles: string[]) => {
    for (const doc of folder.documents ?? []) {
      if (seenDocuments.has(doc.id)) continue;
      seenDocuments.add(doc.id);
      entries.push({
        key: `doc-${doc.id}`,
        kind: 'document',
        title: doc.title,
        reference: doc.referenceNumber,
        detail: `Revision ${doc.revision}`,
        trail: titles.join(' › '),
        href: readerHref(doc) ?? withOrganization(`/library/${slugs.join('/')}`, organizationId),
        status: doc.status,
      });
    }
    for (const child of folder.folders ?? []) {
      const childSlugs = [...slugs, child.slug];
      const childTitles = [...titles, child.title];
      entries.push({ key: `folder-${childSlugs.join('/')}`, kind: 'folder', title: child.title, detail: 'Folder', trail: titles.join(' › '), href: withOrganization(`/library/${childSlugs.join('/')}`, organizationId) });
      visit(child, childSlugs, childTitles);
    }
  };
  visit(root, [], []);
  return entries;
}
