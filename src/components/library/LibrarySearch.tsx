'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import { Icon, StatusBadge } from '@/components/admin/ui';
import type { SearchEntry } from './libraryIndex';
import styles from './DocumentLibrary.module.scss';

const MAX_RESULTS = 8;

/** Find any folder or document by title, reference number or aircraft folder. Filters data already on the page. */
export default function LibrarySearch({ entries, large }: { entries: SearchEntry[]; large?: boolean }) {
  const [query, setQuery] = useState('');
  const resultsId = useId();
  const term = query.trim().toLowerCase();

  const matches = useMemo(() => {
    if (term.length < 2) return [];
    const words = term.split(/\s+/);
    return entries
      .map((entry) => {
        const haystack = `${entry.title} ${entry.reference ?? ''} ${entry.trail}`.toLowerCase();
        if (!words.every((word) => haystack.includes(word))) return null;
        const score = (entry.title.toLowerCase().startsWith(term) ? 0 : entry.title.toLowerCase().includes(term) ? 1 : 2) + (entry.kind === 'folder' ? 0 : 0.5);
        return { entry, score };
      })
      .filter((item): item is { entry: SearchEntry; score: number } => Boolean(item))
      .sort((a, b) => a.score - b.score);
  }, [entries, term]);

  return (
    <div className={`${styles.search} ${large ? styles.searchLarge : ''}`} role="search">
      <label className={styles.srOnly} htmlFor={`${resultsId}-input`}>Search folders and documents</label>
      <Icon name="search" className={styles.searchIcon} />
      <input
        id={`${resultsId}-input`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Escape') setQuery(''); }}
        placeholder="Search by document title, reference number or aircraft…"
        autoComplete="off"
        aria-controls={term.length >= 2 ? resultsId : undefined}
      />
      {term.length >= 2 && (
        <div id={resultsId} className={styles.results}>
          <p className={styles.resultsStatus} role="status">
            {matches.length === 0 ? `No folders or documents match “${query.trim()}”.` : `${matches.length} ${matches.length === 1 ? 'result' : 'results'}${matches.length > MAX_RESULTS ? `, showing the first ${MAX_RESULTS}` : ''}`}
          </p>
          <ul>
            {matches.slice(0, MAX_RESULTS).map(({ entry }) => (
              <li key={entry.key}>
                <Link href={entry.href} className={styles.result}>
                  <span className={styles.resultIcon}><Icon name={entry.kind === 'folder' ? 'folder' : 'file'} /></span>
                  <span className={styles.resultText}>
                    <strong>{entry.title}</strong>
                    <small>{[entry.reference && `Ref. ${entry.reference}`, entry.kind === 'document' ? entry.detail : null, entry.trail].filter(Boolean).join(' · ') || entry.detail}</small>
                  </span>
                  {entry.kind === 'document' ? (entry.status === 'current' ? <StatusBadge tone="success" icon="checkCircle">Current</StatusBadge> : <StatusBadge tone="neutral" icon="layers">Superseded</StatusBadge>) : <StatusBadge tone="neutral" icon="folder">Folder</StatusBadge>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
