/**
 * AcroReader physical page-curl renderer (prototype core).
 *
 * This module is intentionally renderer-agnostic: it accepts PDF.js-rendered page
 * canvases and draws a curled sheet into a presentation canvas. It never touches
 * PDF.js page DOM or annotation/widget elements. Keep the live PDF.js annotation
 * layer above the stationary page and disable it only while a turn is in flight.
 *
 * M0: deterministic canvas mesh with cylindrical fold, reverse-side shading,
 * edge highlights and ambient shadow. M1 integration wires snapshots + gestures.
 */

export type CurlDirection = 'forward' | 'backward';

export interface CurlOptions {
  /** Turn progress, 0 = closed, 1 = fully turned. */
  progress: number;
  direction: CurlDirection;
  /** 0..1; higher values create a tighter, more pronounced curl. */
  curvature?: number;
  /** 0..1; controls fold and page-edge shading. */
  shadow?: number;
  /** Optional book-gutter position in normalized canvas coordinates. */
  spineX?: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * Draw a page curl with a mesh-based cylindrical fold.
 * Caller should paint the underlying next/previous page first, then call this
 * function with the outgoing sheet. This creates the correct reveal-through.
 */
export function drawPhysicalPageCurl(
  context: CanvasRenderingContext2D,
  front: HTMLCanvasElement | OffscreenCanvas,
  back: HTMLCanvasElement | OffscreenCanvas,
  width: number,
  height: number,
  options: CurlOptions,
): void {
  const progress = clamp(options.progress, 0, 1);
  if (progress <= 0 || progress >= 1 || width <= 0 || height <= 0) return;

  const directionSign = options.direction === 'forward' ? 1 : -1;
  const foldAt = directionSign > 0 ? width * (1 - progress) : width * progress;
  const radius = Math.max(18, width * (0.045 + 0.11 * clamp(options.curvature ?? 0.65, 0, 1)));
  const shadowStrength = clamp(options.shadow ?? 0.7, 0, 1);
  const spineX = clamp(options.spineX ?? 0.5, 0.05, 0.95) * width;

  // Mesh resolution is intentionally adaptive but capped to avoid costly redraws
  // on mobile Safari and high-DPI displays.
  const strips = Math.round(clamp(width / 5, 72, 180));
  const stripWidth = width / strips;

  context.save();
  context.globalCompositeOperation = 'source-over';
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';

  // Reveal the adjacent page beneath the moving sheet. The reverse side below
  // is rendered from the outgoing sheet itself, not from this under-page.
  context.drawImage(back, 0, 0, width, height);

  // Soft ambient cast shadow at the moving fold.
  context.save();
  context.globalAlpha = 0.18 * shadowStrength;
  context.filter = `blur(${Math.max(3, radius * 0.16)}px)`;
  context.fillStyle = '#000';
  context.beginPath();
  context.ellipse(foldAt, height * 0.5, radius * 0.7, height * 0.49, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();

  for (let i = 0; i < strips; i++) {
    const x0 = i * stripWidth;
    const x1 = Math.min(width, x0 + stripWidth);
    const center = (x0 + x1) * 0.5;
    const distance = (center - foldAt) * directionSign;
    const folded = distance > 0;
    const theta = folded ? clamp(distance / radius, 0, Math.PI) : 0;
    const projectedWidth = folded ? Math.max(0.25, stripWidth * Math.cos(theta)) : stripWidth;
    const projectedX = folded ? foldAt + directionSign * radius * Math.sin(theta) : center;

    if (folded) {
      // The reverse side belongs to the turning sheet. Mirror its own
      // artwork after the fold crosses 90 degrees; `back` is the page below.
      const showBack = theta > Math.PI * 0.5;
      const source = front;
      const sourceX = showBack ? width - x1 : x0;
      const sourceW = Math.max(1, x1 - x0);
      const destX = projectedX - projectedWidth * 0.5;
      context.save();
      context.translate(destX + (showBack ? projectedWidth : 0), 0);
      if (showBack) context.scale(-1, 1);
      context.drawImage(source, sourceX, 0, sourceW, height, 0, 0, projectedWidth, height);
      context.restore();

      // Cylindrical fold lighting: dark trough, bright ridge, then reverse-side shade.
      const cosine = Math.cos(theta);
      const shade = (0.24 + 0.34 * (1 - Math.abs(cosine))) * shadowStrength;
      context.fillStyle = cosine >= 0
        ? `rgba(0,0,0,${shade})`
        : `rgba(12,20,28,${0.12 * shadowStrength})`;
      context.fillRect(destX, 0, projectedWidth, height);

      if (Math.abs(distance) < radius * 0.22) {
        context.fillStyle = `rgba(255,255,255,${0.18 * shadowStrength})`;
        context.fillRect(destX, 0, Math.max(1, projectedWidth * 0.12), height);
      }
    } else {
      context.drawImage(front, x0, 0, x1 - x0, height, x0, 0, x1 - x0, height);
    }
  }

  // A narrow gutter shadow anchors the sheet in a book rather than a floating card.
  const gutter = context.createLinearGradient(spineX - radius * 0.55, 0, spineX + radius * 0.55, 0);
  gutter.addColorStop(0, 'rgba(0,0,0,0)');
  gutter.addColorStop(0.5, `rgba(0,0,0,${0.2 * shadowStrength})`);
  gutter.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gutter;
  context.fillRect(spineX - radius * 0.55, 0, radius * 1.1, height);

  context.restore();
}

/** Render a page snapshot to a canvas sized for a bounded device pixel ratio. */
export function createPageSnapshot(
  source: HTMLCanvasElement,
  maxPixelRatio = 1.5,
): HTMLCanvasElement {
  const snapshot = document.createElement('canvas');
  const ratio = clamp(Math.min(window.devicePixelRatio || 1, maxPixelRatio), 1, maxPixelRatio);
  snapshot.width = Math.max(1, Math.round(source.width * ratio));
  snapshot.height = Math.max(1, Math.round(source.height * ratio));
  const ctx = snapshot.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for page snapshot.');
  ctx.drawImage(source, 0, 0, snapshot.width, snapshot.height);
  return snapshot;
}
