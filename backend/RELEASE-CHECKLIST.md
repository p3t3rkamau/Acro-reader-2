# M8 Release verification checklist

Run every check against a dedicated Preview deployment and a non-production Neon branch before production.

## Build and code quality
- [ ] `npx prisma validate`
- [ ] `npx prisma generate`
- [ ] `npm run typecheck`
- [ ] `npm run build`
- [ ] `npm run test:security` with `ACROR_TEST_BASE_URL` and a real `ACROR_TEST_DOCUMENT_ID`
- [ ] Review dependency audit output and document accepted risks.

## Identity and account lifecycle
- [ ] Anonymous callers cannot access admin APIs or audit history.
- [ ] Unverified and suspended users cannot sign in or continue using an existing JWT.
- [ ] Verification/invitation tokens are single-use, hashed at rest and expire.
- [ ] Login, registration, resend and invitation endpoints enforce rate limits.
- [ ] Public registration remains disabled until sender domain and abuse controls are configured.

## Organisation and licensing
- [ ] Active member with effective aircraft entitlement can open applicable published documents.
- [ ] User without membership or entitlement is denied.
- [ ] Suspended/revoked membership is denied on the next request.
- [ ] Entitlements before startsAt, after endsAt or revoked are denied.
- [ ] Restricted documents require explicit document grants.
- [ ] Removing a document grant removes access.
- [ ] Multi-variant document appears in each assigned folder with one revision history.

## Document and storage
- [ ] Only private Blob revisions are delivered to viewers.
- [ ] Archived and unpublished documents are not delivered.
- [ ] Superseded revisions remain in history but are not treated as current.
- [ ] Permanent deletion requires exact title confirmation and verified private objects.
- [ ] Upload validates PDF header, content type, size, pathname and private Blob host.
- [ ] No Blob token or permanent private URL is exposed to browser clients.

## HTTP delivery and reader
- [ ] Authenticated GET returns 200 for full response.
- [ ] Range GET returns 206 with correct Content-Range, Content-Length, Accept-Ranges and ETag.
- [ ] Invalid/out-of-bounds range returns 416.
- [ ] HEAD returns headers without a body.
- [ ] If-Range behaviour is correct.
- [ ] Large PDFs load incrementally.
- [ ] InDesign links, buttons/actions and internal navigation work.
- [ ] Search, text selection, annotations, zoom, page controls and gestures work.
- [ ] Test Chrome/Edge desktop, Android Chrome and iOS Safari/tablet.

## Audit history
- [ ] Upload, publish, unpublish, metadata update, archive, restore and permanent deletion are recorded.
- [ ] Viewer, organisation, membership, invitation creation/acceptance/revocation, licence and document-grant changes are recorded.
- [ ] Events identify actor, action, entity and UTC timestamp.
- [ ] Audit API is administrator-only and UI works on desktop/mobile.
- [ ] Review server logs for audit writer failures; application audit is not a substitute for external immutable logging.

## Backup, restore and production approval
- [ ] Create a Neon backup/branch point before migration.
- [ ] Restore into a separate non-production Neon branch and verify users, organisations, licences, documents and revisions.
- [ ] Verify Blob file retention separately; Neon backups do not contain PDFs.
- [ ] Confirm DATABASE_URL, DIRECT_URL, AUTH_SECRET, APP_URL, private Blob token and email variables in intended Vercel environments.
- [ ] Verify Preview/Production environment separation.
- [ ] Review pending migrations and apply only after Preview test, backup and explicit approval.
- [ ] Record rollback plan and release commit SHA.
- [ ] Obtain explicit approval before merging/deploying Production.

**Release status:** Not approved until required checks pass and the user explicitly authorises rollout.
