import Link from 'next/link';
import { auth } from '../../../auth';
import AdminLogoutButton from '@/components/admin/AdminLogoutButton';
import { Alert, EmptyState, Icon, LinkButton, StatusBadge, buttonClass, ui } from '@/components/admin/ui';
import LibrarySearch from '@/components/library/LibrarySearch';
import LibraryTree from '@/components/library/LibraryTree';
import OrganizationSwitcher from '@/components/library/OrganizationSwitcher';
import RecentlyOpened from '@/components/library/RecentlyOpened';
import { buildSearchIndex, countDocuments, readerHref, withOrganization, type OrganizationOption } from '@/components/library/libraryIndex';
import { documentLibrary, findLibraryFolder, getLibraryBreadcrumbs, type LibraryDocument, type LibraryFolder } from '@/data/documentLibrary';
import styles from './DocumentLibrary.module.scss';

type Props = {
  path?: string[];
  organizationId?: string;
  organizationName?: string;
  organizations?: OrganizationOption[];
};

function FolderCard({ folder, href, root }: { folder: LibraryFolder; href: string; root: boolean }) {
  const subfolders = folder.folders?.length ?? 0;
  const documents = countDocuments(folder);
  return (
    <Link className={styles.folderCard} href={href}>
      <span className={styles.folderIcon}><Icon name={root ? 'plane' : 'folder'} /></span>
      <span className={styles.folderCopy}>
        <strong>{folder.title}</strong>
        <small>{folder.description ?? (subfolders ? 'Choose a folder to continue.' : 'Browse documents in this folder.')}</small>
      </span>
      <span className={styles.folderMeta}>
        <span>{[subfolders ? `${subfolders} ${subfolders === 1 ? 'folder' : 'folders'}` : null, `${documents} ${documents === 1 ? 'document' : 'documents'}`].filter(Boolean).join(' · ')}</span>
        <Icon name="chevronRight" />
      </span>
    </Link>
  );
}

function DocumentRow({ doc }: { doc: LibraryDocument }) {
  const href = readerHref(doc);
  const content = (
    <>
      <span className={styles.docIcon}><Icon name="file" /></span>
      <span className={styles.docCopy}>
        <strong>{doc.title}</strong>
        <small>{doc.referenceNumber ? `Ref. ${doc.referenceNumber} · ` : ''}Revision {doc.revision} · Effective {doc.effectiveDate}</small>
      </span>
      {doc.status === 'current' ? <StatusBadge tone="success" icon="checkCircle">Current</StatusBadge> : <StatusBadge tone="neutral" icon="layers">Superseded</StatusBadge>}
      {href && <span className={styles.docOpen}>Open<Icon name="chevronRight" /></span>}
    </>
  );
  return href
    ? <Link className={`${styles.document} ${doc.status === 'superseded' ? styles.superseded : ''}`} href={href}>{content}</Link>
    : <article className={styles.document}>{content}</article>;
}

export default async function DocumentLibrary({ path = [], library = documentLibrary, organizationId, organizationName, organizations = [] }: Props & { library?: LibraryFolder }) {
  const session = await auth();
  const role = session?.user?.role;
  const signedIn = role === 'VIEWER' || role === 'ADMIN';
  const folder = findLibraryFolder(path, library);

  const header = (
    <header className={styles.header}>
      <Link href={withOrganization('/', organizationId)} className={styles.brand}><span className={styles.brandMark} aria-hidden>A</span><span>AcroReader</span></Link>
      <nav className={styles.actions} aria-label="Account and tools">
        {role === 'ADMIN' && <LinkButton href="/admin" icon="dashboard">Administration</LinkButton>}
        {role === 'VIEWER' && <LinkButton href="/organization" icon="building">Organisation workspace</LinkButton>}
        <Link className={buttonClass('secondary')} href="/reader"><Icon name="upload" /><span className={styles.longLabel}>Open PDF from device</span><span className={styles.shortLabel}>Open PDF</span></Link>
        {signedIn ? <AdminLogoutButton /> : <LinkButton href="/login" variant="primary" icon="userCheck">Sign in</LinkButton>}
      </nav>
    </header>
  );

  if (!folder) {
    return (
      <div className={`${ui.tokens} ${styles.page}`}>
        {header}
        <main className={styles.notFound}>
          <EmptyState icon="folder" title="Folder not found" description="This folder doesn’t exist or is no longer available. Return to the library to browse from the top." action={<LinkButton href={withOrganization('/', organizationId)} variant="primary" icon="chevronsLeft">Back to the library</LinkButton>} />
        </main>
      </div>
    );
  }

  const breadcrumbs = getLibraryBreadcrumbs(path, library);
  const childFolders = folder.folders ?? [];
  const documents = folder.documents ?? [];
  const isRoot = path.length === 0;
  const searchEntries = buildSearchIndex(library, organizationId);
  const parentHref = withOrganization(path.length > 1 ? `/library/${path.slice(0, -1).join('/')}` : '/', organizationId);

  return (
    <div className={`${ui.tokens} ${styles.page}`}>
      <a className={styles.skipLink} href="#library-main">Skip to content</a>
      {header}
      <div className={styles.layout}>
        <aside className={styles.sidebar} aria-label="Browse the library"><LibraryTree root={library} path={path} organizationId={organizationId} /></aside>

        <main id="library-main" className={styles.main} tabIndex={-1}>
          <details className={styles.mobileBrowse}>
            <summary><Icon name="folder" />Browse folders</summary>
            <LibraryTree root={library} path={path} organizationId={organizationId} />
          </details>

          <OrganizationSwitcher organizations={organizations} selectedId={organizationId} selectedName={organizationName} />

          {!isRoot && (
            <nav aria-label="Breadcrumb">
              <ol className={ui.breadcrumbs}>
                {breadcrumbs.map((crumb, index) => (
                  <li key={crumb.href}>{index === breadcrumbs.length - 1 ? <span className={ui.breadcrumbCurrent} aria-current="page">{crumb.title}</span> : <Link href={withOrganization(crumb.href, organizationId)}>{index === 0 ? 'All aircraft' : crumb.title}</Link>}</li>
                ))}
              </ol>
            </nav>
          )}

          <section className={isRoot ? styles.hero : styles.titleBlock}>
            <h1>{isRoot ? 'Aircraft documentation library' : folder.title}</h1>
            <p>{folder.description ?? (isRoot ? 'Browse published aircraft manuals and operational documents.' : 'Choose a folder or document below.')}</p>
            {!isRoot && <Link href={parentHref} className={styles.upLink}><Icon name="chevronsLeft" />Back to {path.length > 1 ? breadcrumbs[breadcrumbs.length - 2].title : 'all aircraft'}</Link>}
            <LibrarySearch entries={searchEntries} large={isRoot} />
          </section>

          {!signedIn && (
            <Alert tone="info" title="You can browse without an account">
              Folders and document details are public. Sign in with a viewer account to open the PDFs your organisation is licensed for.
            </Alert>
          )}

          {isRoot && role === 'VIEWER' && <RecentlyOpened />}

          {childFolders.length > 0 && (
            <section className={styles.section} aria-labelledby="folders-heading">
              <div className={styles.sectionHeading}>
                <h2 id="folders-heading">{isRoot ? 'Aircraft families' : 'Folders'}</h2>
                <span>{childFolders.length} {childFolders.length === 1 ? 'folder' : 'folders'}</span>
              </div>
              <div className={styles.grid}>
                {childFolders.map((child) => <FolderCard key={child.slug} folder={child} root={isRoot} href={withOrganization(`/library/${[...path, child.slug].join('/')}`, organizationId)} />)}
              </div>
            </section>
          )}

          {documents.length > 0 && (
            <section className={styles.section} aria-labelledby="documents-heading">
              <div className={styles.sectionHeading}>
                <h2 id="documents-heading">Documents</h2>
                <span>{documents.length} {documents.length === 1 ? 'document' : 'documents'}</span>
              </div>
              <div className={styles.documents}>{documents.map((doc) => <DocumentRow key={doc.id} doc={doc} />)}</div>
            </section>
          )}

          {!childFolders.length && !documents.length && (
            <div className={styles.emptyCard}>
              <EmptyState
                icon="folder"
                title={isRoot ? 'The library is empty' : 'No documents published here yet'}
                description={isRoot ? 'Aircraft folders and documents appear here once an administrator publishes them.' : 'Documents will appear here when an administrator publishes them to this folder.'}
                action={!isRoot ? <LinkButton href={withOrganization('/', organizationId)} icon="chevronsLeft">Back to all aircraft</LinkButton> : undefined}
              />
            </div>
          )}
        </main>
      </div>
      <footer className={styles.footer}>© {new Date().getFullYear()} AcroReader · Aviation document management</footer>
    </div>
  );
}
