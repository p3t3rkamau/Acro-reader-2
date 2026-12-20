'use client';

import { useEffect, useRef } from 'react';
import { drawPhysicalPageCurl } from '@/lib/pdf/PhysicalPageCurl';

type Effect = 'magazine' | 'book' | 'album' | 'notebook' | 'slider' | 'cards' | 'coverflow' | 'one-page';

interface Props {
  container: HTMLDivElement | null;
  currentPage: number;
  enabled: boolean;
  effect: Effect;
  onTurn: (direction: 'forward' | 'backward') => void;
}

/**
 * Presents a real mesh-based curl over the PDF.js page during navigation.
 * PDF.js remains underneath and owns the live annotation/widget layer.
 * This canvas is a short-lived visual overlay only; it never replaces the PDF.
 */
export function PhysicalFlipbookLayer({ container, currentPage, enabled, effect, onTurn }: Props) {
  const previousPage = useRef(0);
  const frame = useRef(0);
  const overlay = useRef<HTMLCanvasElement | null>(null);
  const lastScrollAt = useRef(0);
  const skipNextPageAnimation = useRef(false);
  const gesture = useRef<{ startX: number; startY: number; lastX: number; lastAt: number; velocity: number; progress: number; direction: 'forward' | 'backward'; page: HTMLElement; front: HTMLCanvasElement; back: HTMLCanvasElement; rect: DOMRect; active: boolean } | null>(null);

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

  // Edge-only drag gesture: the middle of the page remains fully interactive
  // for PDF.js widgets, links, and form controls. Vertical pan is never claimed.
  useEffect(() => {
    if (!container || !enabled || !['magazine', 'book', 'album', 'notebook'].includes(effect)) return;
    const edgeWidth = window.matchMedia('(pointer: coarse)').matches ? 52 : 34;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let settleFrame = 0;
    const drawGesture = (progress: number, direction: 'forward' | 'backward', target = gesture.current) => {
      const g = target;
      if (!g) return;
      let layer = overlay.current;
      if (!layer) {
        layer = document.createElement('canvas');
        layer.className = 'acro-physical-curl-overlay';
        layer.setAttribute('aria-hidden', 'true');
        overlay.current = layer;
      }
      layer.style.position = 'fixed'; layer.style.left = g.rect.left + 'px'; layer.style.top = g.rect.top + 'px';
      layer.style.width = g.rect.width + 'px'; layer.style.height = g.rect.height + 'px';
      layer.style.zIndex = '100'; layer.style.pointerEvents = 'none';
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      if (layer.width !== Math.max(1, Math.round(g.rect.width * ratio))) layer.width = Math.max(1, Math.round(g.rect.width * ratio));
      if (layer.height !== Math.max(1, Math.round(g.rect.height * ratio))) layer.height = Math.max(1, Math.round(g.rect.height * ratio));
      if (!layer.isConnected) document.body.appendChild(layer);
      const ctx = layer.getContext('2d'); if (!ctx) return;
      ctx.clearRect(0, 0, layer.width, layer.height);
      drawPhysicalPageCurl(ctx, g.front, g.back, layer.width, layer.height, {
        progress: Math.max(.002, Math.min(.998, progress)), direction,
        curvature: effect === 'book' ? .92 : effect === 'album' ? .36 : effect === 'notebook' ? .48 : .68,
        shadow: effect === 'book' ? .9 : effect === 'album' ? .62 : effect === 'notebook' ? .48 : .72,
        spineX: direction === 'forward' ? .04 : .96,
        paperThickness: effect === 'book' ? .9 : effect === 'album' ? .72 : effect === 'notebook' ? .18 : .42,
        texture: effect === 'album' ? .12 : effect === 'book' ? .42 : .3,
        gloss: effect === 'album' ? .72 : .04,
      });
    };
    const settle = (target: NonNullable<typeof gesture.current>, from: number, to: number, direction: 'forward' | 'backward', commit: boolean) => {
      cancelAnimationFrame(settleFrame);
      const started = performance.now();
      const duration = reducedMotion ? 0 : Math.max(110, Math.min(260, 110 + Math.abs(to - from) * 170));
      const ease = (t: number) => 1 - Math.pow(1 - t, 3);
      if (duration === 0) {
        drawGesture(to, direction, target);
        overlay.current?.remove();
        if (commit) { skipNextPageAnimation.current = true; onTurn(direction); }
        return;
      }
      const tick = (now: number) => {
        const t = Math.min(1, (now - started) / duration);
        drawGesture(from + (to - from) * ease(t), direction, target);
        if (t < 1) settleFrame = requestAnimationFrame(tick);
        else {
          overlay.current?.remove();
          if (commit) { skipNextPageAnimation.current = true; onTurn(direction); }
        }
      };
      settleFrame = requestAnimationFrame(tick);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('.annotationLayer, a, button, input, select, textarea')) return;
      const page = (e.target as HTMLElement).closest<HTMLElement>('.page[data-page-number]');
      if (!page) return;
      const rect = page.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const direction = x < edgeWidth ? 'backward' : x > rect.width - edgeWidth ? 'forward' : null;
      if (!direction) return;
      const n = Number(page.dataset.pageNumber);
      const pageNumbers = Array.from(container.querySelectorAll<HTMLElement>('.page[data-page-number]'))
        .map((node) => Number(node.dataset.pageNumber)).filter(Number.isFinite);
      const maxPage = Math.max(0, ...pageNumbers);
      if ((direction === 'backward' && n <= 1) || (direction === 'forward' && n >= maxPage)) return;
      const currentCanvas = page.querySelector<HTMLCanvasElement>('canvas');
      const adjacent = container.querySelector<HTMLElement>(`.page[data-page-number="${n + (direction === 'forward' ? 1 : -1)}"]`);
      const adjacentCanvas = adjacent?.querySelector<HTMLCanvasElement>('canvas');
      if (!currentCanvas || !adjacentCanvas) return;
      cancelAnimationFrame(settleFrame);
      overlay.current?.remove();
      gesture.current = {
        startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastAt: e.timeStamp,
        direction, page, front: currentCanvas, back: adjacentCanvas, rect, active: false, progress: 0, velocity: 0,
      };
    };
    const onMove = (e: PointerEvent) => {
      const g = gesture.current; if (!g) return;
      const dx = e.clientX - g.startX, dy = e.clientY - g.startY;
      if (!g.active && Math.abs(dy) > Math.abs(dx) * 1.15) { gesture.current = null; return; }
      const expectedSign = g.direction === 'forward' ? -1 : 1;
      if (dx * expectedSign < 0 || Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      g.active = true;
      const elapsed = Math.max(1, e.timeStamp - g.lastAt);
      g.velocity = (e.clientX - g.lastX) / elapsed;
      g.lastX = e.clientX; g.lastAt = e.timeStamp;
      g.progress = Math.max(0, Math.min(.98, Math.abs(dx) / g.rect.width));
      e.preventDefault();
      drawGesture(g.progress, g.direction);
    };
    const onUp = () => {
      const g = gesture.current; if (!g) return;
      gesture.current = null;
      if (!g.active) return;
      // Complete on a meaningful pull or a fast flick; otherwise return the
      // sheet to its resting position instead of flipping on every tiny drag.
      const expectedVelocity = g.direction === 'forward' ? -g.velocity : g.velocity;
      const commit = g.progress >= .42 || (g.progress >= .12 && expectedVelocity > .55);
      settle(g, g.progress, commit ? 1 : 0, g.direction, commit);
    };
    const onCancel = () => {
      const g = gesture.current; if (!g) return;
      gesture.current = null;
      if (g.active) settle(g, g.progress, 0, g.direction, false);
    };
    container.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      container.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      cancelAnimationFrame(settleFrame);
      overlay.current?.remove();
      gesture.current = null;
    };
  }, [container, enabled, effect, onTurn]);



  // Non-paper presets use horizontal swipe + snap rather than page curl.
  // The four styles share navigation semantics but retain separate visual
  // treatments in the reader stylesheet.
  useEffect(() => {
    if (!container || !enabled || !['slider', 'cards', 'coverflow', 'one-page'].includes(effect)) return;
    let start: { x: number; y: number; lastX: number; lastAt: number; velocity: number; page: HTMLElement } | null = null;
    let claimed = false;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || (event.target as HTMLElement).closest('.annotationLayer, a, button, input, select, textarea')) return;
      const page = (event.target as HTMLElement).closest('.page[data-page-number]');
      if (!page) return;
      start = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastAt: event.timeStamp, velocity: 0, page: page as HTMLElement };
      claimed = false;
    };
    const onMove = (event: PointerEvent) => {
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!claimed && Math.abs(dy) > Math.abs(dx) * 1.15) { start = null; return; }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      claimed = true;
      const elapsed = Math.max(1, event.timeStamp - start.lastAt);
      start.velocity = (event.clientX - start.lastX) / elapsed;
      start.lastX = event.clientX;
      start.lastAt = event.timeStamp;
      start.page.style.transition = 'none';
      start.page.style.transform = `translateX(${Math.max(-110, Math.min(110, dx * .32))}px) rotate(${Math.max(-5, Math.min(5, dx * .018))}deg)`;
      event.preventDefault();
    };
    const onUp = () => {
      if (!start) return;
      const activePage = start.page;
      const dx = start.lastX - start.x;
      const velocity = start.velocity;
      start = null;
      const commit = claimed && (Math.abs(dx) >= 72 || (Math.abs(dx) >= 24 && Math.abs(velocity) > .55));
      if (claimed) {
        activePage.style.transition = 'transform 150ms ease-out';
        activePage.style.transform = commit ? `translateX(${dx < 0 ? '-110%' : '110%'}) rotate(${dx < 0 ? '-6deg' : '6deg'})` : '';
        window.setTimeout(() => { activePage.style.transition = ''; activePage.style.transform = ''; }, 180);
      }
      if (commit) window.setTimeout(() => onTurn(dx < 0 ? 'forward' : 'backward'), 90);
      claimed = false;
    };
    const onCancel = () => { const page = start?.page; if (page) { page.style.transition = 'transform 140ms ease-out'; page.style.transform = ''; window.setTimeout(() => { page.style.transition = ''; }, 150); } start = null; claimed = false; };
    container.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      container.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [container, enabled, effect, onTurn]);


  // Coverflow: show live-neighbour previews as inert visual cards around the
  // active PDF.js page. Only the side controls receive pointer input; the
  // active page and its annotation/widget layer remain untouched and clickable.
  useEffect(() => {
    if (!container || !enabled || effect !== 'coverflow') return;
    const active = container.querySelector<HTMLElement>(`.page[data-page-number="${currentPage}"]`);
    const activeRect = active?.getBoundingClientRect();
    if (!active || !activeRect || activeRect.width < 2 || activeRect.height < 2) return;
    const buttons: HTMLButtonElement[] = [];
    const makePreview = (pageNumber: number, direction: 'backward' | 'forward') => {
      const page = container.querySelector<HTMLElement>(`.page[data-page-number="${pageNumber}"]`);
      const source = page?.querySelector<HTMLCanvasElement>('canvas');
      if (!source) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'acro-coverflow-neighbour';
      button.dataset.direction = direction;
      button.setAttribute('aria-label', direction === 'backward' ? `Go to page ${pageNumber}` : `Go to page ${pageNumber}`);
      button.style.cssText = [
        'position:fixed','z-index:90','top:0','width:clamp(66px,12vw,148px)',
        'height:min(42vh,220px)','padding:0','overflow:hidden','border:1px solid rgba(255,255,255,.35)',
        'border-radius:7px','background:#172331','box-shadow:0 16px 36px rgba(0,0,0,.38)',
        'cursor:pointer','transform-style:preserve-3d','transition:transform 180ms ease,opacity 180ms ease',
      ].join(';');
      const preview = document.createElement('canvas');
      preview.width = Math.min(source.width, 360);
      preview.height = Math.max(1, Math.round(preview.width * source.height / Math.max(1, source.width)));
      preview.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
      preview.getContext('2d')?.drawImage(source, 0, 0, preview.width, preview.height);
      button.appendChild(preview);
      button.addEventListener('click', () => onTurn(direction));
      document.body.appendChild(button);
      buttons.push(button);
      const sideWidth = Math.min(148, Math.max(66, window.innerWidth * .12));
      const gap = Math.min(26, Math.max(8, window.innerWidth * .018));
      const left = direction === 'backward'
        ? Math.max(4, activeRect.left - sideWidth - gap)
        : Math.min(window.innerWidth - sideWidth - 4, activeRect.right + gap);
      button.style.left = `${left}px`;
      button.style.top = `${activeRect.top + Math.max(0, (activeRect.height - Math.min(activeRect.height * .42, 220)) / 2)}px`;
      button.style.height = `${Math.min(activeRect.height * .42, 220)}px`;
      button.style.transform = direction === 'backward'
        ? 'perspective(900px) rotateY(24deg) scale(.92)'
        : 'perspective(900px) rotateY(-24deg) scale(.92)';
    };
    makePreview(currentPage - 1, 'backward');
    makePreview(currentPage + 1, 'forward');
    const reposition = () => {
      const rect = active.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) { buttons.forEach((button) => { button.style.visibility = 'hidden'; }); return; }
      buttons.forEach((button) => {
        const direction = button.dataset.direction as 'backward' | 'forward';
        const width = button.getBoundingClientRect().width || Math.min(148, Math.max(66, window.innerWidth * .12));
        const gap = Math.min(26, Math.max(8, window.innerWidth * .018));
        const left = direction === 'backward' ? Math.max(4, rect.left - width - gap) : Math.min(window.innerWidth - width - 4, rect.right + gap);
        button.style.left = `${left}px`;
        button.style.top = `${rect.top + Math.max(0, (rect.height - Math.min(rect.height * .42, 220)) / 2)}px`;
        button.style.visibility = 'visible';
      });
    };
    container.addEventListener('scroll', reposition, { passive: true });
    window.addEventListener('resize', reposition);
    return () => {
      container.removeEventListener('scroll', reposition);
      window.removeEventListener('resize', reposition);
      buttons.forEach((button) => button.remove());
    };
  }, [container, enabled, effect, currentPage, onTurn]);

  // Desktop corner anticipation: hovering near a page corner lifts the sheet
  // slightly but never navigates. The overlay is pointer-inert, so PDF widgets
  // and links remain owned by PDF.js.
  useEffect(() => {
    if (!container || !enabled || !['magazine', 'book'].includes(effect)) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.buttons !== 0 || gesture.current) return;
      const target = event.target as HTMLElement;
      if (target.closest('.annotationLayer, a, button, input, select, textarea')) {
        overlay.current?.remove();
        return;
      }
      const page = target.closest<HTMLElement>('.page[data-page-number]');
      if (!page) { overlay.current?.remove(); return; }
      const rect = page.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const inCorner = y < 72 || y > rect.height - 72;
      const direction = x < 58 ? 'backward' : x > rect.width - 58 ? 'forward' : null;
      if (!inCorner || !direction) { overlay.current?.remove(); return; }
      const pageNumber = Number(page.dataset.pageNumber);
      const adjacent = container.querySelector<HTMLElement>(
        `.page[data-page-number="${pageNumber + (direction === 'forward' ? 1 : -1)}"]`
      );
      const front = page.querySelector<HTMLCanvasElement>('canvas');
      const back = adjacent?.querySelector<HTMLCanvasElement>('canvas');
      if (!front || !back) { overlay.current?.remove(); return; }
      let canvas = overlay.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.className = 'acro-physical-curl-overlay';
        canvas.setAttribute('aria-hidden', 'true');
        overlay.current = canvas;
      }
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      Object.assign(canvas.style, {
        position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`,
        width: `${rect.width}px`, height: `${rect.height}px`,
        zIndex: '100', pointerEvents: 'none',
      });
      if (!canvas.isConnected) document.body.appendChild(canvas);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawPhysicalPageCurl(ctx, front, back, canvas.width, canvas.height, {
        progress: .12, direction,
        curvature: effect === 'book' ? .92 : .68,
        shadow: effect === 'book' ? .9 : .72,
        spineX: direction === 'forward' ? .04 : .96,
        paperThickness: effect === 'book' ? .9 : effect === 'album' ? .72 : effect === 'notebook' ? .18 : .42,
        texture: effect === 'album' ? .12 : effect === 'book' ? .42 : .3,
        gloss: effect === 'album' ? .72 : .04,
      });
    };
    const clear = () => { if (!gesture.current) overlay.current?.remove(); };
    container.addEventListener('pointermove', onMove);
    container.addEventListener('pointerleave', clear);
    return () => {
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerleave', clear);
      overlay.current?.remove();
    };
  }, [container, enabled, effect]);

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
    if (skipNextPageAnimation.current) { skipNextPageAnimation.current = false; return; }
    // A page-number change caused by ordinary viewport scrolling should remain
    // a scroll, not be misinterpreted as a page-turn animation.
    if (performance.now() - lastScrollAt.current < 220) return;

    const direction = currentPage > from ? 'forward' : 'backward';
    const oldPage = container.querySelector<HTMLElement>(`.page[data-page-number="${from}"]`);
    const newPage = container.querySelector<HTMLElement>(`.page[data-page-number="${currentPage}"]`);
    const oldCanvas = oldPage?.querySelector<HTMLCanvasElement>('canvas');
    const newCanvas = newPage?.querySelector<HTMLCanvasElement>('canvas');
    if (!oldCanvas || !newCanvas || !newPage) return;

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
