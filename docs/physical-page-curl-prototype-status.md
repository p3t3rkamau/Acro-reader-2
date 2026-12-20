# Physical flipbook engine — implementation status

Branch: `feature/physical-page-curl-engine`

## Implemented prototype

- Mesh-based canvas page curl with forward/backward direction, adjustable curvature and shadow.
- Reveals the adjacent page underneath the moving sheet.
- Mirrors the outgoing sheet artwork for its reverse side rather than incorrectly using the next page as the reverse.
- Corrected canvas transform for the reverse-side projection.
- Bounded device-pixel-ratio animation overlay; PDF.js remains the source of truth.
- Drag from the page edge for Magazine, Book, Album and Notebook.
- Release threshold and velocity-based flick completion; short pulls animate back to rest.
- Pointer cancellation, edge/page boundary guards, and protection against a duplicate page-change animation.
- Corner hover anticipation for Magazine and Book. Hover only lifts the corner; it never navigates.
- Horizontal swipe navigation for Slider, Cards, Coverflow and One Page presets.
- Separate visual treatments for Slider, Cards, Coverflow and One Page. Cards now keeps two paper backplates behind the live PDF.js page and supports drag-to-dismiss with release/return feedback. Coverflow now renders clickable adjacent-page previews around the live page; previews are snapshots only, while the active page remains fully interactive.
- Live PDF.js widget/annotation DOM is not cloned, reparented, flattened or replaced by the canvas overlay.

## What this is not yet

This is an integrated prototype, not a production-certified Heyzine-equivalent engine. Several refinements remain:
- Further physical validation of the new thickness/texture/gloss lighting profile; this is still a procedural approximation, not a measured paper simulation.
- Full drag interaction polish across two-page spreads, mixed page sizes, touch devices and different PDF.js page layouts.
- Visual acceptance is still required for the Cards deck and Coverflow neighbour previews at phone/tablet/desktop sizes. Coverflow currently exposes adjacent pages only, not an arbitrary-depth carousel.
- Snapshot/cache lifecycle and large-document performance profiling. Snapshot creation now uses a strict pixel budget and avoids multiplying PDF.js backing dimensions by devicePixelRatio a second time.
- Full keyboard, accessibility and reduced-motion acceptance pass. Reduced-motion now settles physical drags without running the curl animation.

## Safety constraints

- PDF.js remains responsible for document rendering, links, widgets, GoTo actions, bookmarks and search.
- Do not clone/reparent PDF.js annotation DOM.
- Do not alter PDF bytes, authentication, licensing, access checks, document APIs or progress persistence.
- Do not render every page of a large manual at once.
- Normal and Two-page modes remain unchanged; Flipbook remains opt-in until acceptance tests pass.

## Supplied QRH sample — structural inspection (not runtime interaction testing)

Inspected `/mnt/data/qrh-m0.pdf` (3 pages, PDF 1.7, AcroForm, 940,221 bytes). The PDF contains 180 Widget annotations (58, 63 and 59 per page) and 168 additional-action `/D` GoTo actions (56 per page). A further 27 direct `/A` GoTo actions were found (7, 12 and 8 per page). Named destinations include `QRH1722.indd:Bookmark 18:18`, `QRH1722.indd:Bookmark 7:7`, and the return action `acrostudio.return.p3` targeting page 1. The file has no document-level JavaScript.

This confirms the test fixture contains real named and direct GoTo actions. It does **not** prove PDF.js dispatches all actions correctly in the running reader; click-through verification still requires the browser app and a loaded fixture.

## Acceptance tests still pending

- Verify Cards drag-to-dismiss, cancellation and next-card reveal at document boundaries.
- Verify Coverflow adjacent preview positioning, click navigation, scroll and resize behaviour.

- Supplied 3-page QRH: original appearance and all 180 widget buttons.
- Forward/backward turns and named/direct GoTo actions, including return-to-page-1.
- Toolbar navigation, bookmarks, search and resume progress.
- Mouse and touch interaction without breaking vertical scrolling or PDF controls.
- Phone, tablet and desktop layout; Safari and Chromium.
- Build/typecheck, memory profiling and long-document performance.

Automated checks are being rerun after the latest gesture fixes. Browser automation and physical-device acceptance still require a running app and device/browser session. The sample PDF was structurally inspected only; button clicks and GoTo dispatch remain unverified. Do not merge the draft PR until those checks pass.
