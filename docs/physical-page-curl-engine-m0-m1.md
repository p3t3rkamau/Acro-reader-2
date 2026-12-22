# AcroReader physical page-curl engine — M0/M1 engineering plan

Status: isolated implementation branch; existing reader remains untouched.
Branch: `feature/physical-page-curl-engine`
Base: `feature/reader-cross-platform-flipbook`

## Goals

Build a realistic, touch-capable physical page-curl presentation for Flipbook mode while preserving PDF.js as the source of truth for document rendering, annotation appearance, navigation, permissions, and reading progress.

The new renderer must be opt-in until it passes the acceptance suite. Normal and two-page modes must remain unchanged.

## Findings from the supplied QRH sample

Inspected `qrh-m0.pdf` (3 pages, PDF 1.7, AcroForm present, no document-level JavaScript).

| Page | Widget annotations | GoTo additional actions (/AA /D) | Direct GoTo actions (/A) |
|---|---:|---:|---:|
| 1 | 58 | 56 | 7 |
| 2 | 63 | 56 | 12 |
| 3 | 59 | 56 | 7 |
| **Total** | **180** | **168** | **26** |

- The controls are PDF `/Widget` annotations with `/FT /Btn`, not ordinary link annotations.
- Most widgets carry a mouse-down additional action (`/AA /D`) whose action is `/GoTo` to a named InDesign destination (for example `QRH1722.indd:Bookmark 18:18`).
- Some widgets also have a direct `/A /GoTo` action.
- The custom `acrostudio.return.p3` widget has a direct GoTo destination to page 1.
- PyMuPDF reports no JavaScript action on the sampled widgets. The destinations and actions must still be validated through PDF.js in-browser because named-destination resolution is runtime behavior.

Important: PDF `/AA /D` means mouse-down, not mouse-enter. It does not by itself explain a page jump caused by merely hovering. Do not rewrite or suppress these actions to work around the hover symptom.

## Renderer decision

Use a page-curl engine in **canvas/image presentation mode**, not by handing PDF.js live page DOM nodes to an HTML flipbook engine.

Reason: HTML page-flip engines may clone/reparent page DOM for their animation. Cloning PDF.js annotation layers risks duplicated widget IDs, stale event listeners, duplicated focus targets, and broken link-service bindings.

### Proposed pipeline

1. PDF.js remains responsible for loading the original PDF and rendering its page canvases.
2. The page-curl renderer receives page images/canvas snapshots only. It never owns or mutates PDF.js page or annotation DOM.
3. A separate interaction overlay is mounted above the stationary visible page(s), using PDF.js annotation/widget geometry transformed into the rendered page viewport.
4. While a sheet is actively turning, its overlay is temporarily made inert and hidden from pointer/focus navigation. Once the turn settles, the destination page overlay is re-enabled.
5. PDF.js remains the sole executor of supported GoTo, named-destination, URI, bookmark, search, and form/widget actions.
6. A single navigation bridge observes PDF.js `pagechanging` / link-service destination changes and asks the page-curl renderer to animate to the destination. It must prevent feedback loops when the flipbook itself initiated the navigation.
7. Page rasters are cached in a bounded LRU and generated on demand around the current spread; never eagerly rasterise every page of a large manual at full resolution.

### Navigation bridge contract

- User drags/flips a sheet -> renderer emits target page -> PDF.js link service navigates -> existing reader state/progress updates.
- PDF widget/link/bookmark/search action -> PDF.js resolves destination -> bridge animates renderer to resolved page.
- Toolbar page number / next / previous -> PDF.js navigation -> bridge animates renderer.
- Direct non-adjacent destination -> use a controlled animated turn or a documented instant jump for very long distances; do not simulate hundreds of sequential page turns.
- If an action cannot be resolved by PDF.js, preserve current existing unsupported-action notice behavior.

## M0/M1 acceptance gates

- [ ] Three supplied pages render with their original colors, typography, and artwork.
- [ ] At least one soft page curl is visually convincing in both directions.
- [ ] No page content is flattened into the source PDF; raster snapshots are presentation-only.
- [ ] All 180 widget overlays are accounted for by PDF.js (no dropped or duplicated controls).
- [ ] The 56 named GoTo controls per page resolve to the same destinations as normal PDF.js mode.
- [ ] Page 3 return control reaches page 1.
- [ ] Controls remain clickable on stationary pages and cannot be clicked through a moving sheet.
- [ ] No hover-only navigation.
- [ ] Page-turn gestures work with mouse, touch, and keyboard alternatives.
- [ ] Reduced-motion preference disables animation without disabling navigation.
- [ ] Existing search, zoom, bookmarks, reading progress, trial access, and document permission checks remain unchanged.
- [ ] Large-document memory stays bounded by the raster cache.
- [ ] Normal and two-page modes regress cleanly.

## Rollout and safety

- Keep this work on the isolated feature branch.
- Do not replace the current Flipbook renderer until M0/M1 tests pass.
- Do not modify API routes, database schema, authentication, licensing, document delivery, or original PDF bytes for this feature.
- Do not merge the existing reader PR or this branch without explicit approval.
