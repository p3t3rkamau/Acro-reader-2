# Physical page-curl engine — prototype status

Branch: `feature/physical-page-curl-engine`

## Implemented in this commit

`src/lib/pdf/PhysicalPageCurl.ts` is the first renderer core prototype:
- Draws a page sheet using a strip mesh and cylindrical fold projection.
- Supports forward and backward turns.
- Exposes curvature and shadow controls.
- Draws the page reverse, fold lighting, edge highlight, ambient cast shadow and gutter shading.
- Includes bounded-DPR page snapshot helper.
- Operates only on raster snapshots; it does not mutate PDF.js DOM or PDF widget annotations.

## Important status

This is the renderer core, **not yet wired into the production Flipbook UI**. It must not be presented as a complete Heyzine-like engine yet. The next implementation step is a turn controller and PDF.js integration:
1. Capture the outgoing and underlying incoming page canvases at current display scale.
2. Draw the next page as the reveal background.
3. Animate `progress` with requestAnimationFrame and an easing curve.
4. Keep PDF.js annotation widgets live on the stationary page; temporarily make the moving sheet overlay inert.
5. At completion, let PDF.js own the final page and restore its annotations.
6. Route PDF.js pagechanging/navigation events through this controller without recursive navigation.

## Design constraints

- Do not clone/reparent PDF.js annotation DOM.
- Do not alter PDF bytes, authentication, access checks, document APIs or progress persistence.
- Do not rasterize every page of a large manual at once; cache only a small window around current page/spread and release stale snapshots.
- Reduced-motion must bypass animation but keep navigation.
- The current reader remains the fallback until actual QRH acceptance tests pass.

## Acceptance tests still pending

- Supplied 3-page QRH, original appearance and all buttons.
- Forward/backward turn, direct GoTo and return-to-page-1 actions.
- Mouse drag, touch drag, toolbar navigation, bookmarks and search.
- Responsive spread/phone layout.
- Build/typecheck, Safari cloud device run, and long-document memory/performance.
