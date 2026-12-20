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
- Separate visual treatments for Slider, Cards, Coverflow and One Page; Cards includes stacked-sheet decoration.
- Live PDF.js widget/annotation DOM is not cloned, reparented, flattened or replaced by the canvas overlay.

## What this is not yet

This is an integrated prototype, not a production-certified Heyzine-equivalent engine. Several refinements remain:
- More physically accurate reverse-paper texture, thickness and lighting across the whole turn.
- Drag interaction polish across spreads, touch devices and different PDF.js page layouts.
- A true card-stack navigation model and a richer multi-page Coverflow arrangement; current versions provide distinct presentation/transition styles and swipe navigation, not a fully independent 3D carousel/card deck.
- Snapshot/cache lifecycle and large-document performance profiling.
- Full keyboard, accessibility and reduced-motion acceptance pass.

## Safety constraints

- PDF.js remains responsible for document rendering, links, widgets, GoTo actions, bookmarks and search.
- Do not clone/reparent PDF.js annotation DOM.
- Do not alter PDF bytes, authentication, licensing, access checks, document APIs or progress persistence.
- Do not render every page of a large manual at once.
- Normal and Two-page modes remain unchanged; Flipbook remains opt-in until acceptance tests pass.

## Acceptance tests still pending

- Supplied 3-page QRH: original appearance and all 180 widget buttons.
- Forward/backward turns and named/direct GoTo actions, including return-to-page-1.
- Toolbar navigation, bookmarks, search and resume progress.
- Mouse and touch interaction without breaking vertical scrolling or PDF controls.
- Phone, tablet and desktop layout; Safari and Chromium.
- Build/typecheck, memory profiling and long-document performance.

No local build or browser/device acceptance run has been performed in this environment. Do not merge the draft PR until those checks pass.
