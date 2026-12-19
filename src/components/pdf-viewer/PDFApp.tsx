'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFSource } from '@/types/pdf';
import { parsePDFUrl } from '@/utils/fileValidation';
import { OpenScreen } from './OpenScreen';
import PDFViewer from './PDFViewer';

/** Top-level switch: open screen <-> reader. Supports /?url=https://... for direct links. */
export default function PDFApp() {
  const [source, setSource] = useState<PDFSource | null>(null);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [initialPage, setInitialPage] = useState<number | undefined>(undefined);
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackedDocumentKey = useRef<string | null>(null);
  const pendingOpen = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('url');
    const requestedPage = Number.parseInt(params.get('page') ?? '', 10);
    const explicitPage = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : undefined;
    setInitialPage(explicitPage);
    // Authenticated readers can resume their last page; an explicit ?page= always wins.
    if (!explicitPage && raw?.startsWith('/api/documents/')) {
      try {
        const docUrl = new URL(raw, window.location.origin);
        const match = docUrl.pathname.match(/^\\/api\\/documents\\/([^/]+)\\/file$/);
        const revisionId = docUrl.searchParams.get('revision');
        if (match && revisionId && !docUrl.searchParams.has('trial')) {
          const query = new URLSearchParams({ documentId: match[1], revisionId });
          void fetch(`/api/user/document-progress?${query}`, { credentials: 'same-origin' })
            .then((res) => res.ok ? res.json() : null)
            .then((data) => { if (data?.page > 1) setInitialPage(data.page); })
            .catch(() => {});
        }
      } catch { /* Resume is optional; opening the document must still work. */ }
    }
    if (!raw) return;
    const parsed = parsePDFUrl(raw)
      ?? (raw.startsWith('/api/documents/') ? new URL(raw, window.location.origin) : null);
    if (parsed) setSource({ kind: 'url', url: parsed.href });
    else setStartupError('The link in the address bar is not a valid web address.');
  }, []);

  const recordPageProgress = useCallback((page: number) => {
    if (!source || source.kind !== 'url') return;

    let parsed: URL;
    try {
      parsed = new URL(source.url, window.location.origin);
    } catch {
      return;
    }

    const match = parsed.pathname.match(/^\/api\/documents\/([^/]+)\/file$/);
    const revisionId = parsed.searchParams.get('revision');
    // Passwordless trial sessions do not create authenticated viewer history.
    if (parsed.searchParams.has('trial')) return;
    if (!match || !revisionId || parsed.origin !== window.location.origin) return;

    const documentId = match[1];
    const key = `${documentId}:${revisionId}`;
    if (trackedDocumentKey.current !== key) {
      trackedDocumentKey.current = key;
      pendingOpen.current = true;
    }

    if (progressTimer.current) clearTimeout(progressTimer.current);
    progressTimer.current = setTimeout(() => {
      const opened = pendingOpen.current;
      pendingOpen.current = false;
      void fetch('/api/user/document-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        keepalive: true,
        body: JSON.stringify({
          documentId,
          revisionId,
          page,
          opened,
        }),
      }).catch(() => {
        // Reading remains available if progress recording is temporarily offline.
      });
    }, 900);
  }, [source]);

  const close = useCallback(() => {
    if (progressTimer.current) clearTimeout(progressTimer.current);
    progressTimer.current = null;
    trackedDocumentKey.current = null;
    pendingOpen.current = false;
    setSource(null);
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  // A new object per opened document so re-opening the same file creates a fresh engine.
  return source
    ? <PDFViewer key={source.kind === 'file' ? `${source.file.name}-${source.file.lastModified}-${source.file.size}` : source.url} source={source} onClose={close} onPageChange={recordPageProgress} initialPage={initialPage} />
    : <OpenScreen onOpen={setSource} initialError={startupError} />;
}
