import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hashTrialToken } from '@/lib/permissions/trial-link-access';
import { prisma } from '@/lib/db/prisma';
import styles from './trial.module.scss';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'AcroReader document trial',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

type Props = { params: Promise<{ token: string }> };

export default async function TrialPage({ params }: Props) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();

  const link = await prisma.documentShareLink.findFirst({
    where: {
      tokenHash: hashTrialToken(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      label: true,
      expiresAt: true,
      items: {
        orderBy: { createdAt: 'asc' },
        select: {
          documentId: true,
          revisionId: true,
          document: {
            select: {
              id: true,
              title: true,
              referenceNumber: true,
              description: true,
              archivedAt: true,
            },
          },
          revision: {
            select: {
              id: true,
              revision: true,
              effectiveDate: true,
              status: true,
              storageVisibility: true,
            },
          },
        },
      },
    },
  });

  if (!link) notFound();

  const documents = link.items.filter((item) =>
    !item.document.archivedAt &&
    ['PUBLISHED', 'SUPERSEDED'].includes(item.revision.status) &&
    item.revision.storageVisibility === 'PRIVATE',
  );

  if (!documents.length) notFound();

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>ACRO<span>READER</span></Link>
        <span className={styles.secure}>SECURE TRIAL ACCESS</span>
      </header>

      <section className={styles.hero}>
        <p className={styles.eyebrow}>DOCUMENT PREVIEW</p>
        <h1>{link.label}</h1>
        <p>This private trial gives you access to the aviation documents listed below. No account is required.</p>
        <div className={styles.expiry}>Access expires {new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(link.expiresAt)} UTC</div>
      </section>

      <section className={styles.documents} aria-label="Trial documents">
        <div className={styles.sectionHeading}>
          <div><h2>Included documents</h2><p>{documents.length} document{documents.length === 1 ? '' : 's'} available in this trial</p></div>
          <span>PDF LIBRARY</span>
        </div>
        {documents.map((item) => {
          const fileUrl = `/api/documents/${item.documentId}/file?${new URLSearchParams({ revision: item.revisionId, trial: token }).toString()}`;
          const readerUrl = `/reader?${new URLSearchParams({ url: fileUrl }).toString()}`;
          return (
            <article className={styles.document} key={item.documentId}>
              <div className={styles.documentIcon}>PDF</div>
              <div className={styles.documentInfo}>
                <h3>{item.document.title}</h3>
                <p>{item.document.referenceNumber || 'Aviation document'} · Revision {item.revision.revision}</p>
                {item.document.description && <small>{item.document.description}</small>}
              </div>
              <Link href={readerUrl} className={styles.openButton}>Open document <span>→</span></Link>
            </article>
          );
        })}
      </section>

      <footer className={styles.footer}>
        <p>Access is limited to this trial link and the documents selected by the library administrator.</p>
        <p>AcroReader · Aviation document management</p>
      </footer>
    </main>
  );
}
