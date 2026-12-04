# AcroReader backend rebuild roadmap

## Non-negotiable boundary

The existing PDF reader is protected. Do not rewrite or replace PDF.js, its loading/range behaviour, page rendering, text/annotation layers, InDesign links/actions, zoom, gestures, navigation, or its viewer UI as part of the backend migration.

Backend changes must adapt to the reader's existing document-opening contract. If the current viewer expects a URL or a particular document descriptor, build an adapter/API response that preserves that contract rather than changing the PDF engine.

All work happens in this repository. No second repository will be created.

## Target architecture

- Next.js App Router and Route Handlers for the backend API.
- Prisma ORM with Neon PostgreSQL, following the proven connection pattern from p3t3rkamau/vcard-platform.
- Auth.js for authentication and sessions.
- Zod for request validation.
- Vercel Blob for PDF storage. Protected manuals must use a private Blob store and authenticated server-side delivery.
- Existing React/SCSS frontend and PDF.js viewer remain in place.

Suggested locations:
- `prisma/schema.prisma`, `prisma/migrations/`: database schema and versioned migrations.
- `src/app/api/**/route.ts`: API endpoints.
- `src/lib/db/prisma.ts`: singleton Prisma client.
- `src/lib/auth/**`: authentication and session helpers.
- `src/lib/permissions/**`: organisation and document access rules.
- `src/lib/storage/**`: private Blob operations.
- `src/lib/services/**`: business logic.
- `backend/README.md`, `backend/ARCHITECTURE.md`, `backend/API.md`: backend documentation.

## Deadline MVP — demonstration build (priority before M2–M8)

The immediate delivery target is a working, presentable MVP before expanding the full platform. This is a temporary priority shift, not a replacement for the roadmap below.

### MVP access model (confirmed)
- One administrator account signs in to manage the catalogue and upload documents.
- Public visitors can browse the aircraft catalogue and open documents that have been published.
- No public registration, organisation invitations, memberships or entitlement enforcement in this MVP.
- The public-document decision means published PDF URLs are publicly readable. Do not upload confidential or restricted manuals to this MVP store. Private delivery and per-organisation access remain in M5/M3.

### MVP delivery sequence
1. [x] Implement admin-only Auth.js Credentials login using a server-configured administrator account; local build verification pending.
2. [x] Add protected admin dashboard and PDF upload form; local build and upload verification pending.
3. [x] Add additive fileUrl schema migration and verified Blob-to-Neon registration service; migration not yet applied.
4. [x] Extend catalogue data contract with file URL and add links to the existing reader; end-to-end verification pending.
5. [ ] Open a selected published PDF through the existing PDF.js reader without changing protected reader files.
6. [ ] Test large-file upload, PDF byte-range loading, desktop/mobile layout and deployment.

### MVP technical guardrails
- Use a public Vercel Blob store only for documents explicitly approved for public reading; anyone with a blob URL can read those files.
- Use Vercel Blob client uploads for aviation PDFs larger than the Vercel Functions 4.5 MB server-request limit.
- Keep the admin credential hash and Auth.js secret server-only.
- Do not expose upload-token generation to unauthenticated callers.
- Do not implement email verification, Resend, invitations, organisation roles or entitlements as part of this deadline MVP.
- Keep all existing reader/PDF.js files protected.
- Use additive Prisma migrations; review and obtain approval before applying them to Neon.

Acceptance: administrator can sign in, upload a PDF and enter its aircraft/category/revision metadata; the document appears in the existing public catalogue and opens in the current PDF.js reader.

---

## Milestones

### M0 — Protect and inventory (completed)
- Work on a dedicated feature branch.
- Inventory Payload references, dependencies, routes and environment variables.
- Identify frontend data contracts and the PDF viewer's exact document-loading contract.
- Record files that must remain untouched.
- No schema changes, dependency removal or reader edits in this milestone.

Acceptance: inventory is documented; the reader files to protect are identified.

### M1 — Remove Payload and establish Prisma + Neon (in progress)
- [x] Add pinned Prisma 7 packages and the Neon adapter.
- [x] Define the initial AcroReader schema and review its baseline migration.
- [x] Add the Prisma singleton and database health endpoint.
- [x] Apply the initial migration to the dedicated, empty `Designer Hub` Neon database.
- [x] Commit `prisma/migrations/20261128000000_initial_acroreader/migration.sql` and `migration_lock.toml` to this feature branch; the baseline migration is now version-controlled.
- [x] Replace the live Payload HTTP catalogue fetch with a Prisma-backed service while preserving the `LibraryFolder` contract.
- [x] Remove Payload-specific catalogue messaging and the obsolete Payload setup section from the README.
- [x] Add an idempotent starter-category SQL seed.
- [x] Run the category seed and verify the catalogue still renders correctly (user confirmed the catalogue files are accessible in the frontend).
- [ ] Complete a repository-wide check for remaining live Payload configuration or runtime references.

Acceptance: no live Payload imports/dependencies/configuration remain; app builds; Prisma connects to the intended Neon database; catalogue uses the new data layer and renders its seeded category structure.

### M2 — Authentication and users (deferred until after MVP; architecture agreed)
- [ ] Expand MVP admin authentication into the full Auth.js user model and account lifecycle.
- [ ] Standardise Argon2id password hashing and Zod validation across registered users.
- [ ] Implement hybrid registration: public signup plus organisation invitations.
- [ ] Create new accounts with `UserStatus.ACTIVE`; require verified email before sign-in.
- [ ] Add single-use, expiring email-verification tokens; store token digests only.
- [ ] Add single-use, expiring organisation invitations with email matching and safe membership creation.
- [ ] Add login, registration, verify-email, resend-verification, logout and invitation-acceptance flows.
- [ ] Add server-side active-user/session helpers and protect server operations; do not rely on middleware alone.
- [ ] Add durable rate limiting and transactional email delivery before public production launch.
- [ ] Integrate Resend behind a provider-neutral server-only email service; configure sender identity and canonical APP_URL.
- [ ] Add tests for registration, verification, invitations, login, suspended accounts, session expiry and authorization.
- [ ] Preserve the PDF reader and its loading contract.

Confirmed decisions:
- Registration: hybrid (public registration + organisation invitations).
- Email verification: required before sign-in.
- New account status: ACTIVE; verification is a separate gate and does not change the account status.

Acceptance: a user can register, verify and sign in; an invited user can accept an invitation only with the matching verified email; suspended/unverified users are denied; no account receives manual access without membership and entitlement checks.

### M3 — Organisations and licensing

Implementation on `feature/m3-organisations-licensing`:
- [x] Global administrator can create and edit organisations; creation requires an active, verified initial OWNER.
- [x] Organisation membership listing and role/status management (OWNER, ADMIN, EDITOR, VIEWER; ACTIVE, SUSPENDED, REVOKED).
- [x] Existing M2 invitation flow creates membership only after matching verified-email acceptance.
- [x] Aircraft-variant entitlements with optional start and end dates.
- [x] Revocation immediately blocks access on the next PDF request.
- [x] Document-level grants can be attached to an active organisation entitlement, including document-only entitlements.
- [x] Restricted documents require an explicit document grant even if the organisation holds an aircraft-series entitlement.
- [x] Central server-side document permission service checks active user, active membership, entitlement dates/status, document archive state and published revision.
- [x] Every PDF GET/HEAD/range request passes through the same entitlement check; PDF.js and its reader contract are unchanged.
- [x] One document can be linked to multiple aircraft variants. The catalogue service already renders that single document record in each linked variant folder.
- [ ] Automated authorization tests and manual multi-organisation/expiry/revocation verification.
- [ ] Owner/admin self-service management UI and role-specific document operations are extended in later administration work.

**Confirmed licensing rule:** an active aircraft-variant entitlement grants access to every non-restricted published document linked to that variant. A document marked Restricted requires an explicit document-level grant. A document-only entitlement grants access only to the document(s) explicitly attached to it. An entitlement is effective only within its start/end dates and while its status is ACTIVE.

**Multi-series manuals:** upload one PDF once and select every applicable variant (for example, Series 100, 200 and 300). AcroReader stores one document and one revision history, links it to all selected variants, and renders it in each corresponding catalogue folder.

Acceptance: viewers can open only published documents covered by an active organisation membership and effective aircraft or document entitlement.

### M4 — Aviation document catalogue
- Aircraft series, categories, document types.
- Documents and revisions.
- Draft/published/superseded lifecycle, effective dates, revision notes, uploader and audit history.
- Admin CRUD and validation.

Acceptance: admin can create a document and publish a revision without editing database rows manually.

### M5 — Private file storage and range delivery
- Create a new private Vercel Blob store.
- Store only Blob pathname and metadata in PostgreSQL; never expose tokens or permanent public URLs.
- Upload and verify files.
- Authenticated route checks session, account, membership, entitlement, document and revision state on every request.
- Correct HTTP Range/206/Content-Range/Accept-Ranges/Content-Length/ETag behaviour for PDF.js.
- Plan migration of any existing public PDFs; do not assume changing code makes old public files private.

Acceptance: authorised PDF.js requests load incrementally; unauthorised and copied requests fail; large-file and multi-range tests pass.

### M6 — Frontend integration (adapter-first)
- Preserve the existing catalogue component contract.
- Connect document selection to the protected file endpoint.
- Keep the existing reader component and PDF.js API unchanged wherever possible.

Acceptance: catalogue and existing reader work end-to-end against the new backend; InDesign internal navigation remains functional.

### M7 — Administration and audit management
- [x] Global administrator viewer creation and account suspension/reactivation.
- [x] Organisation creation and editing, with an active verified initial owner.
- [x] Organisation membership role/status management and final-owner protection.
- [x] Aircraft-variant licensing with optional start/end dates, expiry evaluation and immediate revocation.
- [x] Explicit document-level licence exceptions and grant removal.
- [x] Document metadata, revision publishing, superseding, unpublishing, archiving, restoring and guarded permanent deletion.
- [x] Append-only application audit events for viewer, organisation, membership, licence, invitation, upload, revision, archive/restore and document metadata actions.
- [x] Administrator audit-history page and paginated, admin-only audit API.
- [ ] Verify audit coverage and actor attribution in Preview; audit writer currently logs failures without failing the business operation.

Acceptance: routine administration is available in the UI and important actions are visible in the audit history.

### M8 — Verification and production
- [ ] Add an unauthenticated API/PDF access smoke-test script using Node's built-in test runner.
- [ ] Typecheck and production build on the complete M7/M8 branch.
- [ ] Automated tests for authentication, organisation membership, aircraft/document entitlements, expiry, revocation and archive state.
- [ ] Desktop/tablet/mobile tests.
- [ ] InDesign links/actions, search, annotations, zoom, gestures and large PDFs.
- [ ] Authenticated GET/HEAD and byte-range tests, including 206/416 and required headers.
- [ ] Backup and restore rehearsal on a non-production Neon branch.
- [ ] Production environment/secrets review and controlled rollout approval.

Acceptance: release checklist passed, backup/restore verified, and production rollout explicitly approved.

## Working rules

1. Never change the PDF viewer engine as a shortcut for backend integration.
2. No direct public Blob URLs for protected manuals.
3. No secrets in client components, NEXT_PUBLIC variables or API responses.
4. Validate all input and enforce authorization server-side on every protected operation.
5. Use additive, reviewed Prisma migrations. Never run `migrate reset` against any valuable database.
6. Never apply a production migration without a verified backup, staging test and explicit approval.
7. Keep each milestone small, typechecked and build-verified before proceeding.
8. Do not merge to main or trigger production deployment without the user's approval.

## Initial inventory (M0)

Initial inventory recorded at M0 (historical snapshot; items below describe the pre-Prisma state):
- Payload catalogue fetch: `src/lib/server/getDocumentLibrary.ts`.
- Catalogue entry points: `src/app/page.tsx` and `src/app/library/[...segments]/page.tsx`.
- Catalogue presentation/data contract: `src/components/library/DocumentLibrary.tsx` and `src/data/documentLibrary.ts`.
- Existing reader route: `src/app/reader/page.tsx`.
- PDF.js dependency: `pdfjs-dist` in `package.json`.
- Current dependencies do not include Payload or Prisma; the Payload integration is an HTTP catalogue fetch, not an installed CMS SDK.
- Current Payload environment variable: `PAYLOAD_API_URL`.
- Existing frontend uses Next.js 15, React 19, TypeScript and Sass.

See `backend/ARCHITECTURE.md` for the traced reader loading flow, exact URL/range contract, catalogue data contract, and protected file list.


#### Resend email setup checklist
- [ ] Create a Resend account and a restricted sending API key.
- [ ] Add `RESEND_API_KEY` and `RESEND_FROM_EMAIL` to local environment variables and Vercel (server-side only).
- [ ] Choose the AcroReader canonical production URL and set `APP_URL` in each environment.
- [ ] Verify the production sending domain and configure the DNS records supplied by Resend.
- [ ] Implement the server-only provider-neutral email service and templates.
- [ ] Test verification, resend and invitation emails in development before production use.
