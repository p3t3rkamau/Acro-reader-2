import Link from 'next/link';
import type { LibraryFolder } from '@/data/documentLibrary';
import { withOrganization } from './libraryIndex';
import styles from './DocumentLibrary.module.scss';

/** Expandable folder tree. Folders on the current path are open and the current folder is highlighted. */
function TreeLevel({ folders, base, path, organizationId }: { folders: LibraryFolder[]; base: string[]; path: string[]; organizationId?: string }) {
  return (
    <ul className={styles.tree}>
      {folders.map((folder) => {
        const slugs = [...base, folder.slug];
        const href = withOrganization(`/library/${slugs.join('/')}`, organizationId);
        const onPath = slugs.every((slug, index) => path[index] === slug);
        const current = onPath && slugs.length === path.length;
        const link = <Link href={href} className={`${styles.treeLink} ${current ? styles.treeCurrent : ''}`} aria-current={current ? 'page' : undefined}>{folder.title}</Link>;
        return (
          <li key={folder.slug}>
            {folder.folders?.length ? (
              <details open={onPath}>
                <summary><span className={styles.treeCaret} aria-hidden />{link}</summary>
                <TreeLevel folders={folder.folders} base={slugs} path={path} organizationId={organizationId} />
              </details>
            ) : <div className={styles.treeLeaf}>{link}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export default function LibraryTree({ root, path, organizationId }: { root: LibraryFolder; path: string[]; organizationId?: string }) {
  return (
    <nav aria-label="Library folders" className={styles.treeNav}>
      <Link href={withOrganization('/', organizationId)} className={`${styles.treeAll} ${path.length === 0 ? styles.treeCurrent : ''}`} aria-current={path.length === 0 ? 'page' : undefined}>All aircraft</Link>
      <TreeLevel folders={root.folders ?? []} base={[]} path={path} organizationId={organizationId} />
    </nav>
  );
}
