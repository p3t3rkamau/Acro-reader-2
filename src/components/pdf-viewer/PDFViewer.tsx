'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { usePDFDocument } from '@/hooks/usePDFDocument';
import { usePDFGestures } from '@/hooks/usePDFGestures';
import { usePDFKeyboard } from '@/hooks/usePDFKeyboard';
import type { OutlineNode, PDFSource } from '@/types/pdf';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { PDFBookmarks } from './PDFBookmarks';
import { PDFError } from './PDFError';
import { PDFLoading } from './PDFLoading';
import { PDFMobileControls } from './PDFMobileControls';
import { PDFPasswordDialog } from './PDFPasswordDialog';
import { PDFToolbar } from './PDFToolbar';
import { PhysicalFlipbookLayer } from './PhysicalFlipbookLayer';
import styles from './PDFViewer.module.scss';

interface Props { source: PDFSource; onClose: () => void; onPageChange?: (page: number) => void; initialPage?: number }

function sourceName(source: PDFSource): string {
  if (source.kind === 'file') return source.file.name;
  try { return decodeURIComponent(new URL(source.url).pathname.split('/').pop() || source.url); } catch { return source.url; }
}

/**
 * Reader screen: toolbar, bookmarks, the PDF.js scroll container, overlays.
 * All document logic lives in PDFEngine; this component only wires UI to it.
 */
export default function PDFViewer({ source, onClose, onPageChange, initialPage }: Props) {
  const layout = useLayoutMode();
  const phone = layout === 'phone';
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // PDF.js needs the scroll container and the inner ".pdfViewer" element to exist as real DOM nodes.
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const setContainerRef = useCallback((node: HTMLDivElement | null) => { containerRef.current = node; setContainer(node); }, []);

  const [outlineOpen, setOutlineOpen] = useState(false);
  const [readerMode, setReaderMode] = useState<'normal' | 'spread' | 'flipbook'>('normal');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [flipEffect, setFlipEffect] = useState<'magazine' | 'book' | 'album' | 'notebook' | 'slider' | 'cards' | 'coverflow' | 'one-page'>('notebook');
  const flipEffectHydrated = useRef(false);
  const previousPage = useRef(0);
  const [headerVisible, setHeaderVisible] = useState(true);
  const [pillVisible, setPillVisible] = useState(true);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const suppressScrollUntil = useRef(0);
  const visRef = useRef({ header: true, pill: true });
  visRef.current = { header: headerVisible, pill: pillVisible };

  // After a jump on a phone, hide the header so the target page is not covered by it.
  const onJump = useCallback(() => {
    if (layoutRef.current === 'phone') { suppressScrollUntil.current = performance.now() + 600; setHeaderVisible(false); }
  }, []);
  const onNotice = useCallback((text: string) => setNotice({ id: Date.now(), text }), []);

  const { state, engine, passwordRequest } = usePDFDocument(source, containerRef, viewerRef, { onJump, onNotice, compactPages: phone });

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('acroreader-theme');
      const savedMode = localStorage.getItem('acroreader-reading-mode');
      const savedSound = localStorage.getItem('acroreader-flip-sound');
      const savedEffect = localStorage.getItem('acroreader-flip-effect');
      if (savedSound === 'true' || savedSound === 'false') setSoundEnabled(savedSound === 'true');
      if (savedTheme === 'light' || savedTheme === 'dark') setTheme(savedTheme);
      if (savedMode === 'normal' || savedMode === 'spread' || savedMode === 'flipbook') setReaderMode(savedMode);
      if (savedEffect && ['magazine', 'book', 'album', 'notebook', 'slider', 'cards', 'coverflow', 'one-page'].includes(savedEffect)) setFlipEffect(savedEffect as typeof flipEffect);
    } catch { /* Private browsing may block storage; controls still work in-session. */ }
  }, []);
  useEffect(() => { try { localStorage.setItem('acroreader-theme', theme); } catch {} }, [theme]);
  useEffect(() => { try { localStorage.setItem('acroreader-reading-mode', readerMode); } catch {} }, [readerMode]);
  useEffect(() => { try { localStorage.setItem('acroreader-flip-sound', String(soundEnabled)); } catch {} }, [soundEnabled]);
  useEffect(() => {
    if (!flipEffectHydrated.current) { flipEffectHydrated.current = true; return; }
    try { localStorage.setItem('acroreader-flip-effect', flipEffect); } catch {}
  }, [flipEffect]);
  useEffect(() => { engine?.setSpreadMode(readerMode === 'spread' || readerMode === 'flipbook'); }, [engine, readerMode]);

  // On iOS Safari the PDF.js annotation overlay can occasionally lose hit-testing
  // after orientation/viewport changes. Re-enable taps without modifying PDF content.
  useEffect(() => {
    if (!container) return;
    const refreshAnnotations = () => container.querySelectorAll<HTMLElement>('.annotationLayer, .annotationLayer a').forEach((el) => {
      el.style.pointerEvents = 'auto';
      el.style.touchAction = 'manipulation';
    });
    refreshAnnotations();
    const observer = new MutationObserver(refreshAnnotations);
    observer.observe(container, { childList: true, subtree: true });
    window.addEventListener('orientationchange', refreshAnnotations);
    return () => { observer.disconnect(); window.removeEventListener('orientationchange', refreshAnnotations); };
  }, [container, state.status]);

  // Every page change (including PDF GoTo actions) gets the same optional page-turn cue.
  useEffect(() => {
    if (state.status !== 'ready' || state.currentPage < 1) return;
    if (previousPage.current === 0) { previousPage.current = state.currentPage; return; }
    if (previousPage.current === state.currentPage) return;
    const direction = state.currentPage > previousPage.current ? 'next' : 'previous';
    previousPage.current = state.currentPage;
    if (readerMode !== 'flipbook') return;
    // PhysicalFlipbookLayer renders real mesh curl for physical-paper presets.
    // The non-paper presets retain their intentionally distinct transition families.
    if (['slider', 'cards', 'coverflow', 'one-page'].includes(flipEffect)) {
      const page = containerRef.current?.querySelector<HTMLElement>(`.page[data-page-number="${state.currentPage}"]`);
      if (page) {
        page.classList.remove('acro-turn', 'acro-turn-next', 'acro-turn-previous');
        void page.offsetWidth;
        page.classList.add('acro-turn', `acro-turn-${direction}`);
        window.setTimeout(() => page.classList.remove('acro-turn', 'acro-turn-next', 'acro-turn-previous'), 800);
      }
    }
    // Tiny synthesized paper-flick cue (no remote audio asset); optional and gesture initiated.
    if (!soundEnabled) return;
    try {
      const AudioContextCtor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        const ctx = new AudioContextCtor();
        const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.075), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) * .18;
        const source = ctx.createBufferSource(); source.buffer = buffer;
        const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1500;
        const gain = ctx.createGain(); gain.gain.value = .35;
        source.connect(filter); filter.connect(gain); gain.connect(ctx.destination); source.start();
        source.onended = () => { void ctx.close(); };
      }
    } catch { /* Audio is decorative; navigation always succeeds without it. */ }
  }, [readerMode, soundEnabled, state.currentPage, state.status]);
  const name = sourceName(source);
  const title = state.title ?? name;

  const initialPageApplied = useRef(false);

  // Resume a previously saved page only once after PDF.js has finished loading.
  useEffect(() => {
    if (initialPageApplied.current || state.status !== 'ready' || !engine || !initialPage || initialPage <= 1) return;
    initialPageApplied.current = true;
    engine.goToPage(Math.min(initialPage, state.numPages));
  }, [engine, initialPage, state.numPages, state.status]);

  // Report ready-page changes to the host without changing PDF.js rendering.
  useEffect(() => {
    if (state.status === 'ready' && state.currentPage > 0) onPageChange?.(state.currentPage);
  }, [onPageChange, state.currentPage, state.status]);

  usePDFKeyboard(engine);

  const onSingleTap = useCallback(() => {
    const show = !(visRef.current.header && visRef.current.pill);
    setHeaderVisible(show); setPillVisible(show);
  }, []);
  usePDFGestures(engine, container, { onSingleTap: phone ? onSingleTap : undefined });

  // Phone: tuck the toolbars away while scrolling down, bring them back on scroll up.
  useEffect(() => {
    if (!container || !phone) { setHeaderVisible(true); setPillVisible(true); return; }
    let last = container.scrollTop;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = container.scrollTop;
        const delta = y - last;
        if (performance.now() < suppressScrollUntil.current) { last = y; return; }
        if (Math.abs(delta) < 14) return;
        if (delta > 0 && y > 60) { setHeaderVisible(false); setPillVisible(false); }
        else if (delta < 0) { setHeaderVisible(true); setPillVisible(true); }
        last = y;
      });
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => { container.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [container, phone]);

  // Keep "fit width / fit page" correct when the panel opens, the window resizes or the phone rotates.
  useEffect(() => {
    if (!container || !engine) return;
    let raf = 0;
    let w = container.clientWidth, h = container.clientHeight;
    const ro = new ResizeObserver(() => {
      if (container.clientWidth === w && container.clientHeight === h) return;
      w = container.clientWidth; h = container.clientHeight;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => engine.refitIfPreset());
    });
    ro.observe(container);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, [container, engine]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && outlineOpen) setOutlineOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [outlineOpen]);

  const selectBookmark = useCallback((node: OutlineNode) => {
    engine?.goToBookmark(node);
    if (layoutRef.current !== 'desktop') setOutlineOpen(false);
  }, [engine]);

  const common = {
    onGoToPage: (n: number) => engine?.goToPage(n),
    onPrev: () => engine?.previousPage(),
    onNext: () => engine?.nextPage(),
    onBack: () => engine?.goBack(),
    onZoomStep: (d: 1 | -1) => engine?.zoomStep(d),
    onZoomSet: (v: string | number) => engine?.setScale(v),
  };

  return (
    <ErrorBoundary onReset={onClose}>
      <div className={styles.shell} data-layout={layout} data-theme={theme} data-mode={readerMode} data-flip-effect={flipEffect}>
        <PDFToolbar layout={layout} title={title} state={state} outlineOpen={outlineOpen} visible={!phone || headerVisible}
          onToggleOutline={() => setOutlineOpen((o) => !o)} onClose={onClose}
          readerMode={readerMode} theme={theme} onReaderMode={setReaderMode} onTheme={() => setTheme((t) => t === 'dark' ? 'light' : 'dark')} soundEnabled={soundEnabled} onSound={() => setSoundEnabled((v) => !v)} flipEffect={flipEffect} onFlipEffect={setFlipEffect} {...common} />

        <div className={styles.body}>
          {outlineOpen && layout === 'desktop' && (
            <PDFBookmarks mode="docked" outline={state.outline} onSelect={selectBookmark} onClose={() => setOutlineOpen(false)} />
          )}

          <main className={styles.stage}>
            <div ref={setContainerRef} className={styles.container} tabIndex={0} aria-label={`${title}, ${state.numPages} pages`}>
              <div ref={viewerRef} className="pdfViewer" />
            </div>
            <PhysicalFlipbookLayer container={container} currentPage={state.currentPage} enabled={readerMode === 'flipbook'} effect={flipEffect} onTurn={(direction) => direction === 'forward' ? engine?.nextPage() : engine?.previousPage()} />

            {state.status === 'loading' && <PDFLoading name={name} numPages={state.numPages} progress={state.loadProgress} />}
            {state.status === 'error' && state.error && <PDFError error={state.error} onClose={onClose} />}
            {state.renderErrors.length > 0 && (
              <div className={styles.banner} role="alert">
                {state.renderErrors.length === 1 ? `Page ${state.renderErrors[0]} could not be displayed.` : `${state.renderErrors.length} pages could not be displayed.`}
              </div>
            )}
            {phone && state.status === 'ready' && (
              <PDFMobileControls state={state} visible={pillVisible} {...common}
                onReveal={() => { setHeaderVisible(true); setPillVisible(true); }} />
            )}
          </main>
        </div>

        {outlineOpen && layout !== 'desktop' && (
          <>
            <div className={styles.scrim} onClick={() => setOutlineOpen(false)} />
            <PDFBookmarks mode="overlay" outline={state.outline} onSelect={selectBookmark} onClose={() => setOutlineOpen(false)} />
          </>
        )}
        {passwordRequest && (
          <PDFPasswordDialog wrong={passwordRequest.wrong} onSubmit={passwordRequest.resolve} onCancel={() => passwordRequest.resolve(null)} />
        )}
        {notice && <div key={notice.id} className={styles.toast} role="status">{notice.text}</div>}
      </div>
    </ErrorBoundary>
  );
}
