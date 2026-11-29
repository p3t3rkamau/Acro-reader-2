# Interactive PDF Reader

A Next.js (App Router) + TypeScript + SCSS Modules PDF reader built on Mozilla PDF.js, designed so
interactive PDFs exported from InDesign (buttons, links, bookmarks) work on phones, tablets and desktop.
This is **Phases 1–3**: foundation, rendering/navigation/zoom, and the interactive layer.

## Run it

```bash
npm install        # also copies PDF.js assets into public/pdfjs (postinstall)
npm run dev        # http://localhost:3000
npm run build && npm start
```

Open a PDF with "Choose a PDF", drag and drop, or `/?url=https://host/file.pdf`.
For older iOS/Android browsers, install with `PDFJS_LEGACY=1 npm run copy-pdfjs` to ship PDF.js's legacy build.

## Architecture

| Layer | Files | Responsibility |
|---|---|---|
| Engine (no React) | `src/lib/pdf/PDFEngine.ts`, `pdfLoader`, `pdfAnnotations`, `pdfNavigation`, `pdfPerformance`, `pdfCompatibility` | Owns PDF.js: loading, viewer, link service, back history, zoom, outline, compatibility scan |
| Hooks | `src/hooks/*` | Connect the engine to React (lifecycle, gestures, keyboard, layout) |
| UI | `src/components/pdf-viewer/*` | Toolbar, mobile controls, bookmarks, report, dialogs |

The UI can be redesigned without touching the engine.

**How interactivity works.** Every page is canvas + text layer + *annotation layer*. The annotation layer turns the
PDF's real link/widget annotations into DOM elements wired to `PDFLinkService`, which follows GoTo, named
destinations and named actions. Nothing is hardcoded. Bookmarks come from `getOutline()`.

**Performance.** PDF.js's viewer only renders visible pages, keeps an LRU buffer of ≥10 pages, destroys canvases
that leave it and cancels in-flight renders. We add a device-based `maxCanvasPixels` cap, and load local files with
`File.slice()` ranges and URLs with HTTP range requests so large files are not read into memory at once.

## Not included yet (Phases 4–5)

Search, print, share, PDF JavaScript (scripting is deliberately off), `Go forward` named action, saving form values.
No button for these is shown, so nothing looks functional that is not.

See `TESTING.md` for exactly what was tested and what was not.


## Backend rebuild

The original Payload catalogue integration has been retired. The app now uses an in-repository Prisma + Neon backend for catalogue data. Follow [`backend/ROADMAP.md`](backend/ROADMAP.md) for the staged plan and protected PDF-reader boundaries.

## Backend catalogue

The server-rendered aircraft catalogue reads document metadata from the dedicated Neon PostgreSQL database through Prisma. The service maps aircraft series, category hierarchy and published/superseded revisions into the stable `LibraryFolder` UI contract.

The initial Prisma schema and migration are in place. The catalogue service does not expose storage paths or PDF URLs. Connecting catalogue documents to the PDF reader requires the separate authenticated, entitlement-aware, HTTP range-capable file-delivery endpoint described in `backend/ARCHITECTURE.md`.



## M2 authentication branch

The M2 feature branch adds public account registration, single-use email verification, durable database-backed rate limiting, and organisation invitation/acceptance endpoints. Existing administrator-provisioned viewer accounts remain supported and verified as before.

Before enabling registration in a deployment:

1. Apply the additive Prisma migrations on the intended database.
2. Configure `AUTH_SECRET` (at least 32 characters), `APP_URL`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL` as server-only variables.
3. Verify the sender domain with Resend before production use.
4. Set `PUBLIC_REGISTRATION_ENABLED=true` only after email delivery and rate limiting have been tested.

Registration creates an active account with `emailVerified = null`; it does not create an organisation membership or grant access to manuals. A user can sign in only after verification. Organisation invitation acceptance requires a verified signed-in account whose email matches the invitation. Invitations do not grant aircraft/document entitlements.

The Resend integration is isolated behind `src/lib/email/send-email.ts`. Rate-limit identities are HMAC-hashed using `AUTH_SECRET`; raw IP addresses and verification tokens are not stored.
