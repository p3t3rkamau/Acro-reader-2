# M8 Release verification checklist

This checklist must be completed against a dedicated Preview deployment and a non-production Neon branch before any production rollout.

## Build and code quality
- [ ] `npx prisma validate`
- [ ] `npx prisma generate`
- [ ] `npm run typecheck`
- [ ] `npm run build`
- [ ] `npm run test:security` with `ACROR_TEST_BASE_URL` and a real `ACROR_TEST_DOCUMENT_ID`
- [ ] Review dependency audit output; document accepted risks and avoid unreviewed force upgrades.

## Identity and account lifecycle
- [ ] Anonymous caller cannot access admin APIs or audit history.
- [ ] Unverified account cannot sign in.
- [ ] Suspended account cannot sign in or continue using an existing JWT.
- [ ] Password reset/verification/invitation tokens are single-use, hashed at rest and expire.
- [ ] Login, registration, resend and invitation endpoints enforce rate limits.
- [ ] Public registration remains disabled until email sender/domain and abuse controls are configured.

## Organisation and licensing
- [ ] Viewer with active membership and effective aircraft entitlement can open an applicable published document.
- [ ] Viewer without membership or entitlement is denied.
- [ ] Suspended/revoked membership is denied on the next request.
- [ ] Entitlement before startsAt or after endsAt is denied.
- [ ] Revoked entitlement is denied on the next request.
- [ ] Restricted document requires explicit document-level grant.
- [ ] Removing a document grant removes access.
- [ ] One multi-variant document appears in every assigned folder but has one revision history.

## Document and storage
- [ ] Only private Blob revisions can be delivered to non-admin viewers.
- [ ] Archived document and unpublished document are not delivered.
- [ ] Superseded revisions remain in history and are not selected as the current published revision.
- [ ] Permanent deletion requires exact title confirmation and verified private objects; no public/unknown storage reference remains.
- [ ] Upload validates PDF header, content type, size, storage pathname and private Blob host.
- [ ] No Blob token or permanent private URL is exposed to the browser.

## HTTP delivery and reader
- [ ] Authenticated GET returns 200 for a full response.
- [ ] Authenticated Range GET returns 206 with correct Content-Range, Content-Length, Accept-Ranges and ETag.
- [ ] Invalid/out-of-bounds range returns correct 416 response.
- [ ] HEAD returns headers without a response body.
- [ ] If-Range behaviour is correct.
- [ ] Large PDFs load incrementally without buffering the entire file in a server function.
- [ ] InDesign internal links, external links, buttons/actions and page navigation work.
- [ ] Search, text selection, annotations, zoom, page controls and gestures work.
- [ ] Test current Chrome/Edge desktop, Android Chrome and iOS Safari/tablet.

## Audit history
- [ ] Upload, publish, supersede, unpublish, metadata update, archive, restore and permanent deletion are recorded.
- [ ] Viewer creation/status, organisation changes, membership changes, invitations, licence creation/revocation and document grants are recorded.
- [ ] Audit events identify actor, action, entity and UTC timestamp.
- [ ] Audit API is administrator-only; UI is readable on desktop and mobile.
- [ ] Confirm audit writer errors in deployment logs; audit events are best-effort and must not be treated as a substitute for external immutable logging.

## Backup, restore and production approval
- [ ] Create a fresh Neon backup/branch point before migration.
- [ ] Restore a backup into a separate non-production Neon branch and verify users, organisations, licences, documents and revision metadata.
- [ ] Verify Blob backup/retention separately; a Neon backup does not contain PDF files.
- [ ] Confirm private Blob token, DATABASE_URL, DIRECT_URL, AUTH_SECRET, APP_URL and email variables are configured in the intended Vercel environments.
- [ ] Verify production and preview environment separation.
- [ ] Review pending Prisma migrations; apply only after backup, Preview migration and explicit approval.
- [ ] Record rollback plan and release commit SHA.
- [ ] Obtain explicit approval before merging/deploying to Production.

**Release status:** Not approved until every required item is checked and the user explicitly authorises rollout.
