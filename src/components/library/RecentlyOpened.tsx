'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/admin/ui';
import styles from './DocumentLibrary.module.scss';

type RecentDocument = {
  id: string;
  title: string;
  referenceNumber: string | null;
  revision: string;
  effectiveDate: string;
  lastPage: number;
  lastOpenedAt: string;
  href: string;
};

export default function RecentlyOpened() {
  const [items, setItems] = useState<RecentDocument[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/user/recent-documents', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load recent documents.');
        return response.json() as Promise<{ items?: RecentDocument[] }>;
      })
      .then((data) => {
        if (active) setItems(Array.isArray(data.items) ? data.items : []);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });

    return () => { active = false; };
  }, []);

  if (!loaded || items.length === 0) return null;

  return (
    <section className={styles.section} aria-labelledby="recent-documents-heading">
      <div className={styles.sectionHeading}>
        <h2 id="recent-documents-heading">Continue reading</h2>
        <span>Recently opened</span>
      </div>
      <div className={styles.documents}>
        {items.map((item) => (
          <Link className={styles.document} href={item.href} key={item.id}>
            <span className={styles.docIcon} aria-hidden="true"><Icon name="file" /></span>
            <span className={styles.docCopy}>
              <strong>{item.title}</strong>
              <small>
                {item.referenceNumber ? `Ref. ${item.referenceNumber} · ` : ''}
                Revision {item.revision} · Page {item.lastPage} · Opened {new Date(item.lastOpenedAt).toLocaleDateString()}
              </small>
            </span>
            <span className={styles.docOpen}>Resume<Icon name="chevronRight" /></span>
          </Link>
        ))}
      </div>
    </section>
  );
}
