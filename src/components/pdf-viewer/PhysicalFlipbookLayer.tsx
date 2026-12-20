'use client';

import { useEffect, useRef } from 'react';
import { drawPhysicalPageCurl } from '@/lib/pdf/PhysicalPageCurl';

type Effect = 'magazine' | 'book' | 'album' | 'notebook' | 'slider' | 'cards' | 'coverflow' | 'one-page';

interface Props {
  container: HTMLDivElement | null;
  currentPage: number;
  enabled: boolean;
  effect: Effect;
}

/**
 * Presents a real mesh-based curl over the PDF.js page during navigation.
 * PDF.js remains underneath and owns the live annotation/widget layer.
 * This canvas is a short-lived visual overlay only; it never replaces the PDF.
 */
export function PhysicalFlipbookLayer({ container, currentPage, enabled, effect }: Props) {
  const previousPage = useRef(0);
  const frame = useRef(0);
  const overlay = useRef<HTMLCanvasElement | null>(null);
  const lastScrollAt = useRef(0);

  // PDF.js updates currentPage while the reader is being vertically scrolled.
  // Those viewport changes are not deliberate page-turn gestures and must not
  // trigger a curl (especially in Magazine mode). Keep this signal local to the
  // presentation layer; PDF.js navigation and scroll behavior remain untouched.
  useEffect(() => {
    if (!container) return;
    const markScroll = () => { lastScrollAt.current = performance.now(); };
    container.addEventListener('scroll', markScroll, { passive: true });
    return () => container.removeEventListener('scroll', markScroll);
  }, [container]);

  useEffect(() => {
    if (!container || !enabled || currentPage < 1) {
      previousPage.current = currentPage;
      return;
    }
    if (!previousPage.current) {
      previousPage.current = currentPage;
      return;
    }
    const from = previousPage.current;
    previousPage.current = currentPage;
    if (from === currentPage) return;
    // A page-number change caused by ordinary viewport scrolling should remain
    // a scroll, not be misinterpreted as a page-turn animation.
    if (performance.now() - lastScrollAt.current < 220) return;

    const direction = currentPage > from ? 'forward' : 'backward';
    const oldPage = container.querySelector<HTMLElement>(`.page[data-page-number="${from}"]`);
    const newPage = container.querySelector<HTMLElement>(`.page[data-page-number="${currentPage}"]`);
    const oldCanvas = oldPage?.querySelector<HTMLCanvasElement>('canvas');
    const newCanvas = newPage?.querySelector<HTMLCanvasElement>('canvas');
    if (!oldCanvas || !newCanvas) return;

    const stage = container.parentElement;
    if (!stage) return;
    const rect = newPage.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    let canvas = overlay.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'acro-physical-curl-overlay';
      canvas.setAttribute('aria-hidden', 'true');
      overlay.current = canvas;
    }
    canvas.style.position = 'fixed';
    canvas.style.left = `${rect.left}px`;
    canvas.style.top = `${rect.top}px`;
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    canvas.style.zIndex = '100';
    canvas.style.pointerEvents = 'none';
    canvas.style.transformOrigin = direction === 'forward' ? 'left center' : 'right center';
    canvas.style.filter = 'drop-shadow(0 12px 20px rgba(0,0,0,.22))';
    canvas.width = Math.max(1, Math.round(rect.width * Math.min(window.devicePixelRatio || 1, 1.5)));
    canvas.height = Math.max(1, Math.round(rect.height * Math.min(window.devicePixelRatio || 1, 1.5)));
    document.body.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) { canvas.remove(); return; }

    // Snapshot outgoing and incoming pages. Widget DOM is untouched and remains live underneath.
    const front = document.createElement('canvas');
    front.width = canvas.width; front.height = canvas.height;
    front.getContext('2d')?.drawImage(oldCanvas, 0, 0, front.width, front.height);
    const back = document.createElement('canvas');
    back.width = canvas.width; back.height = canvas.height;
    back.getContext('2d')?.drawImage(newCanvas, 0, 0, back.width, back.height);

    // Keep turns snappy; style differences come from material/lighting as well
    // as timing, rather than making every preset a slow variation of one effect.
    const duration = effect === 'album' ? 390 : effect === 'notebook' ? 300 : effect === 'book' ? 460 : 340;
    const start = performance.now();
    cancelAnimationFrame(frame.current);
    const animate = (now: number) => {
      const raw = Math.min(1, (now - start) / duration);
      // Ease-in/out with a brisk finish to avoid the previous sluggish feel.
      const progress = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      ctx.clearRect(0, 0, canvas!.width, canvas!.height);
      drawPhysicalPageCurl(ctx, front, back, canvas!.width, canvas!.height, {
        progress: Math.max(0.002, Math.min(0.998, progress)),
        direction,
        curvature: effect === 'book' ? 0.92 : effect === 'album' ? 0.36 : effect === 'notebook' ? 0.48 : 0.68,
        shadow: effect === 'album' ? 0.62 : effect === 'book' ? 0.9 : effect === 'notebook' ? 0.48 : 0.72,
        spineX: direction === 'forward' ? 0.04 : 0.96,
      });
      if (raw < 1) frame.current = requestAnimationFrame(animate);
      else canvas!.remove();
    };
    frame.current = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(frame.current);
      canvas?.remove();
    };
  }, [container, currentPage, enabled, effect]);

  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    overlay.current?.remove();
  }, []);

  return null;
}
