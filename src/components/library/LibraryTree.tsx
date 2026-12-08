import Link from 'next/link';
import type { LibraryFolder } from '@/data/documentLibrary';
import styles from './DocumentLibrary.module.scss';

/** Expandable folder tree. Folders on the current path are open and the current folder is highlighted. */
function TreeLevel({ folders, base, path }: { folders: LibraryFolder[]; base: string[]; path: string[] }) {
  return (
    <ul className={styles.tree}>
      {folders.map((folder) => {
        const slugs = [...base, folder.slug];
        const href = `/library/${slugs.join('/')}`;
        const onPath = slugs.every((slug, index) => path[index] === slug);
        const current = onPath && slugs.length === path.length;
        const link = <Link href={href} className={`${styles.treeLink} ${current ? styles.treeCurrent : ''}`} aria-current={current ? 'page' : undefined}>{folder.title}</Link>;
        return (
          <li key={folder.slug}>
            {folder.folders?.length ? (
              <details open={onPath}>
                <summary><span className={styles.treeCaret} aria-hidden />{link}</summary>
                <TreeLevel folders={folder.folders} base={slugs} path={path} />
              </details>
            ) : <div className={styles.treeLeaf}>{link}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export default function LibraryTree({ root, path }: { root: LibraryFolder; path: string[] }) {
  return (
    <nav aria-label="Library folders" className={styles.treeNav}>
      <Link href="/" className={`${styles.treeAll} ${path.length === 0 ? styles.treeCurrent : ''}`} aria-current={path.length === 0 ? 'page' : undefined}>All aircraft</Link>
      <TreeLevel folders={root.folders ?? []} base={[]} path={path} />
    </nav>
  );
}
