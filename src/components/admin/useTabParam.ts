'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/** Keeps the active tab in the `?tab=` query parameter so views can be linked and bookmarked. */
export function useTabParam<T extends string>(allowed: readonly T[], fallback: T): [T, (next: T) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const raw = searchParams.get('tab');
  const tab = (allowed as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback;

  const setTab = useCallback((next: T) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === fallback) params.delete('tab'); else params.set('tab', next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [fallback, pathname, router, searchParams]);

  return [tab, setTab];
}
