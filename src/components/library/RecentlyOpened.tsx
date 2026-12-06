'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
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
    <section className={styles.recentSection} aria-labelledby="recent-documents-heading">
      <div className={styles.recentHeading}>
        <div>
          <span>YOUR READING ACTIVITY</span>
          <h2 id="recent-documents-heading">Recently opened</h2>
          <p>Continue where you left off.</p>
        </div>
      </div>
      <div className={styles.recentList}>
        {items.map((item) => (
          <Link className={styles.recentItem} href={item.href} key={item.id}>
            <span className={styles.recentIcon} aria-hidden="true">PDF</span>
            <span className={styles.recentCopy}>
              <strong>{item.title}</strong>
              <small>
                {item.referenceNumber ? `Ref. ${item.referenceNumber} · ` : ''}
                Revision {item.revision} · Page {item.lastPage} · Opened {new Date(item.lastOpenedAt).toLocaleDateString()}
              </small>
            </span>
            <span className={styles.recentResume}>Resume →</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
