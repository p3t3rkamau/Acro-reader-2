# AcroReader backend architecture

## Current integration boundary

The catalogue is server-rendered. Both `src/app/page.tsx` and `src/app/library/[...segments]/page.tsx` call `getDocumentLibrary()`, then pass its result to the existing `DocumentLibrary` component. The stable UI contract is exported from `src/data/documentLibrary.ts`:

- `LibraryFolder`: `slug`, `title`, optional `description`, recursive `folders`, optional `documents`.
- `LibraryDocument`: `id`, `title`, `revision`, `effectiveDate`, `status` (`current | superseded`).

The new repository/service layer must continue returning this shape. Catalogue UI changes are not required for the backend migration.

## PDF opening contract (must remain compatible)

The reader currently accepts this discriminated union from `src/types/pdf.ts`:

```ts
type PDFSource =
  | { kind: 'file'; file: File }
  | { kind: 'url'; url: string };
```

- Local uploads are read through PDF.js `PDFDataRangeTransport` and `File.slice()` in 1 MiB chunks.
- URL sources are passed directly to `pdfjsLib.getDocument({ url, rangeChunkSize })`.
- The URL range chunk size is 256 KiB.
- The engine also probes `Range: bytes=0-0` and treats HTTP 206 as range support.
- PDF.js owns the HTTP range requests, streaming/fallback behaviour, loading progress, password handling and document lifecycle.
- `PDFViewer` is a presentation/wiring component; `PDFEngine` owns PDF.js objects and configures PDF.js `PDFViewer` + `PDFLinkService`. The annotation layer is required for InDesign buttons and links.

For catalogue documents, the future adapter should supply a same-origin URL such as `/api/documents/{documentId}/file` as the existing `{ kind: 'url', url }` source. Do not fetch the whole PDF into a client-side ArrayBuffer or Blob. The API must support PDF.js byte-range requests and return correct 200/206 response headers. Each range request must independently authenticate and authorize the user.

## Protected reader files

Treat these files as off-limits during backend work unless a specific, separately approved reader change is required:

- `src/types/pdf.ts`
- `src/components/pdf-viewer/PDFApp.tsx`
- `src/components/pdf-viewer/PDFViewer.tsx` and its UI children/styles
- `src/components/pdf-viewer/OpenScreen.tsx`
- `src/hooks/usePDFDocument.ts`
- `src/lib/pdf/PDFEngine.ts`
- `src/lib/pdf/pdfLoader.ts`
- `src/lib/pdf/pdfAnnotations.ts`
- `src/lib/pdf/pdfNavigation.ts`
- `src/lib/pdf/pdfPerformance.ts`
- PDF.js worker/assets and `scripts/copy-pdfjs.mjs`

The full PDF viewer folder contains controls for bookmarks, password prompts, loading/error states, mobile navigation and diagnostics. Preserve its component contract and behaviour.

## Backend request flow

1. Server-rendered catalogue calls a server-side service to fetch published document metadata.
2. The service maps database records to the existing `LibraryFolder` contract.
3. A user opens a catalogue document; the app supplies its same-origin protected file endpoint as a URL source.
4. PDF.js makes normal GET and Range requests to that endpoint.
5. Every request checks the authenticated session, active user, active organisation membership, relevant aircraft-series entitlement, optional document restriction, and published revision state.
6. The server streams only the requested bytes from private storage. It never returns a reusable public Blob URL or storage token.

## Neon / Prisma conventions

The vCard reference project uses Prisma 7 with `@prisma/adapter-neon`, a generated client under `src/generated/prisma`, and a singleton in `src/lib/prisma.ts` created with `new PrismaNeon({ connectionString: process.env.DATABASE_URL })`. Treat this as a proven pattern, not a copy-paste template: verify the installed package versions and Prisma 7 configuration requirements against this repository's Next.js 15 setup before adding dependencies.

Use a dedicated AcroReader Neon database or an explicitly isolated schema. Never point migrations at the vCard database. Do not run destructive migrations, reset, or migrate production without a verified backup, staging validation and explicit approval.

## Payload retirement

The only confirmed live Payload integration in the current inventory is the HTTP fetch in `src/lib/server/getDocumentLibrary.ts` using `PAYLOAD_API_URL` and `/api/acro-documents`. The app package currently has no Payload SDK dependency. Replace this data source before removing its references. Existing catalogue components and the reader should not need Payload-specific knowledge.


## Deadline MVP architecture

### Access boundary
The MVP has one environment-configured administrator account. Auth.js Credentials + JWT sessions protect admin pages and upload-token generation. Public visitors may browse published catalogue entries and open their PDFs without signing in. There is no public registration or organisation-level authorization in this phase.

### Public PDF consequence
The MVP public catalogue requires publicly readable PDF delivery. Use a **public** Vercel Blob store for only the documents the user has approved for public reading. Anyone who obtains a public Blob URL can read that file. Never place confidential, licensed-only or otherwise restricted aviation manuals in this store. The later M3/M5 work must migrate protected content to a private Blob store and an authenticated, range-capable delivery route.

### Upload transport
Aviation manuals may exceed Vercel Functions' 4.5 MB request-body limit. Use Vercel Blob client uploads with a server-side token-generation route that requires an active administrator session. Use multipart uploads for very large PDFs. Validate file type and metadata on the server; treat browser-supplied metadata as untrusted. The Blob completion callback should persist the Blob pathname/URL and document revision metadata idempotently.

### Reader integration
Keep the existing PDFSource contract and PDF.js implementation unchanged. Add the uploaded document URL to the server-side catalogue data contract and link the selected document to /reader?url=<encoded-public-blob-url>. Vercel Blob supports HTTP range requests, which is required by the current PDF.js URL loading path.

### MVP authentication
Use Auth.js Credentials with JWT sessions and a single admin account configured by server-only environment variables. Store a password hash (not plaintext) in the environment. No user registration, Resend, email verification, invitations, or organisation models are needed to demonstrate the MVP. These remain part of M2/M3 after the deadline.


## M2 authentication architecture

### Confirmed product decisions

- Registration is hybrid: public self-registration is available, and organisation administrators can invite users.
- Email verification is mandatory before a user can sign in.
- A newly registered account has `UserStatus.ACTIVE` immediately. Email verification is a separate gate: an active account with `emailVerified = null` cannot authenticate.
- Public registration does not create an organisation membership or grant access to manuals.
- An invitation grants only the organisation membership and role encoded in that invitation. Aircraft/document access remains governed by the entitlement checks described above.

### Authentication method

Use Auth.js with its Credentials provider and JWT sessions for the initial email/password implementation. Credentials authentication requires application-owned user/password persistence and JWT sessions; Auth.js does not automatically store credentials users. The application will create users through its own Prisma service, hash passwords with Argon2id, and validate credentials server-side with Zod.

Do not add a Prisma adapter solely for Credentials authentication. Keep the existing Auth.js-compatible `Account`, `Session` and `VerificationToken` models available for a future provider/session strategy, but do not imply that Credentials sign-ins create database `Session` rows.

### Verification and invitation records

Add purpose-specific Prisma records in an additive migration:

- `EmailVerificationToken`: user ID, unique SHA-256 token digest, expiry and consumed timestamp. Generate high-entropy random tokens; send the raw token only in the verification URL; persist only its digest. Verification must be single-use and expiry-checked.
- `OrganizationInvitation`: organisation ID, normalized invited email, invited role, unique token digest, inviter user ID, expiry, accepted and revoked timestamps. Invitation acceptance must require a verified account whose normalized email matches the invitation. It must be single-use and must not create duplicate memberships.

Use a transaction when consuming a token and changing `emailVerified` or creating a membership, so a partially completed acceptance cannot leave inconsistent state. Never trust an organisation ID, role, user ID or entitlement supplied by the browser when accepting an invitation.

### Sign-in and authorization rules

- Reject sign-in when the account is suspended, email is unverified, the password is invalid, or the user does not exist. Return generic credential errors to avoid account enumeration.
- On every protected server operation, re-read the user status from Neon rather than trusting a potentially stale JWT. Membership and entitlement checks remain separate server-side authorization steps.
- Use short-lived JWT sessions (initial target: 12 hours), secure HttpOnly cookies in production, and explicit logout. A status suspension must block protected requests even if the browser still holds a valid JWT.
- Do not use middleware as the only security boundary. Protect Route Handlers, Server Actions and server-rendered protected pages at the data/service boundary.
- Registration and invitation endpoints need input validation, abuse controls and durable rate limiting before public production launch. Do not rely on in-memory rate limits in serverless deployments.

### Email delivery and configuration

Keep email delivery behind a server-only `sendEmail` service so the provider can be changed without changing registration or token logic. Required messages: verify email, resend verification, organisation invitation, and later password reset. Do not log raw verification/invitation tokens or expose them in API responses.

Before production, configure a transactional email provider and a durable rate limiter. Provider credentials and `AUTH_SECRET` remain server-only environment variables. The sender domain must be verified and links must use the canonical application URL, never localhost in production.

### Suggested code layout

- `src/auth.ts` — Auth.js configuration and Credentials provider.
- `src/app/api/auth/[...nextauth]/route.ts` — Auth.js handlers.
- `src/lib/auth/password.ts` — Argon2id hash and verify helpers.
- `src/lib/auth/session.ts` — current-user and active-account helpers.
- `src/lib/auth/tokens.ts` — secure token generation/digest/consumption.
- `src/lib/services/registration.ts` — registration and verification workflows.
- `src/lib/services/invitations.ts` — invite creation, validation and acceptance.
- `src/lib/email/send-email.ts` — provider-neutral email service.
- `src/lib/validation/auth.ts` — Zod request schemas.
- `src/app/(auth)/register/page.tsx`, `login/page.tsx` and verification result pages — auth UI.
- `src/app/api/auth/register/route.ts`, `verify/route.ts`, `resend-verification/route.ts` and invitation routes — application workflows.

Do not modify the protected PDF reader files for M2.


### Resend transactional email implementation

Use the official `resend` Node SDK from a server-only module. Application workflows call a provider-neutral `sendEmail` interface; only that module imports and instantiates the Resend client.

Environment variables (server-only):
- `RESEND_API_KEY` — Resend API key.
- `RESEND_FROM_EMAIL` — sender identity, e.g. `AcroReader <onboarding@resend.dev>` for initial testing, then a sender on a verified domain.
- `APP_URL` — canonical application origin used to construct verification and invitation links; local development may use `http://localhost:3000`.
- `AUTH_SECRET` — Auth.js signing/encryption secret.

Never expose these values to client components, API responses or logs. Never place them in `NEXT_PUBLIC_*` variables. The email service must fail clearly when required configuration is absent and must handle Resend's returned errors; a successful database registration must not silently be reported as email-delivered when sending fails. Design token creation and email dispatch so failed delivery can be retried safely without issuing multiple valid tokens unnecessarily.

Initial email templates:
- Verify your AcroReader email address.
- Your AcroReader organisation invitation.
- Your email verification link has been reissued (resend flow).

Production readiness:
- Verify the sending domain in Resend and configure the DNS records Resend provides.
- Use a verified sender identity in production; the default Resend testing sender is for development/testing.
- Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `APP_URL` and `AUTH_SECRET` separately in local development and Vercel environments.
- Keep provider-specific code inside `src/lib/email/send-email.ts` so a future provider change does not affect auth services.


## M3 organisation and entitlement enforcement

### Organisation roles

- `OWNER`: full organisation control, including ownership and access management.
- `ADMIN`: manage memberships, invitations and licences; cannot transfer or remove the final owner.
- `EDITOR`: intended for organisation document-content workflows; capability helper is available for M4 operations.
- `VIEWER`: read-only access to documents covered by the organisation's licences.

All active organisation members may read licensed documents. Membership suspension or revocation is checked on every PDF request, not just at login.

### Licence rules

- An active, in-date aircraft-variant entitlement grants access to all non-restricted published documents linked to that variant.
- A document linked to multiple variants appears in every matching catalogue folder, but it remains one document record with one revision history.
- A document with `isRestricted = true` requires an explicit `DocumentEntitlement` grant, even when the organisation has an aircraft-variant entitlement.
- A document-only entitlement has no aircraft variants and grants access only to the explicitly attached document(s).
- Entitlements must have status `ACTIVE`, have started, and not have reached `endsAt`. Revoked or expired entitlements do not grant access.

### Server-side access flow

`src/lib/permissions/document-access.ts` is the central document entitlement check. For each viewer PDF GET, HEAD or Range request, the protected route checks:

1. Active verified user.
2. Existing, non-archived document with a published revision.
3. At least one active organisation membership.
4. At least one active entitlement within its effective dates.
5. Either a matching aircraft variant entitlement (for a non-restricted document) or an explicit document grant.

The global environment-configured administrator retains the existing admin preview capability. The existing PDF.js reader, same-origin URL contract, and byte-range streaming implementation remain unchanged.

### M3 API surface

- `GET/POST/PATCH /api/admin/organizations`: global admin organisation listing, creation with an initial verified OWNER, and organisation detail edits.
- `GET/PATCH /api/organizations/:organizationId/members`: member listing and role/status updates for organisation OWNER/ADMIN.
- `GET/POST /api/organizations/:organizationId/entitlements`: list and create aircraft or document-only entitlements.
- `DELETE /api/organizations/:organizationId/entitlements/:entitlementId`: revoke an active entitlement.
- `POST/DELETE /api/organizations/:organizationId/entitlements/:entitlementId/documents`: add or remove a document-level grant.
- Existing M2 invitation endpoints handle invitation creation, listing, revocation and verified-email acceptance. Email sending remains dependent on the configured Resend domain.
