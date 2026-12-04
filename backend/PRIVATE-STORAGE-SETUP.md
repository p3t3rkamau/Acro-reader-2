# AcroReader private Blob storage setup

The public catalogue remains accessible without signing in. Opening a PDF requires an active, administrator-provisioned AcroReader viewer account.

## Create the private store

1. Open the AcroReader project in the Vercel dashboard.
2. Open **Storage** and create a new **Blob** store.
3. Set the store access to **Private**. Do not reuse the existing public store.
4. Connect the private store to the AcroReader Vercel project.
5. Copy the private store's read-write token into the server environment variable `ACROR_READ_WRITE_TOKEN`.
6. Add the same variable to your local `.env` file.
7. Keep the existing `ACRO_READ_WRITE_TOKEN` configured. It is needed temporarily to read and, after private copies are verified, delete old public objects.

Example variable names (never commit token values):

```env
ACRO_READ_WRITE_TOKEN=your_existing_public_store_token
ACROR_READ_WRITE_TOKEN=your_new_private_store_token
```

Configure both variables for the required Vercel environments (Development, Preview and Production as appropriate). Restart the local Next.js server after changing `.env`.

## How the application uses the stores

- New uploads use Vercel Blob client uploads with multipart transfer enabled. The browser sends PDF parts directly to the private store; the Vercel Function only authorises the upload and handles the signed completion callback, so the PDF body never passes through the function.
- The upload token is issued only after an active administrator session is confirmed. It is scoped to a unique `acroreader/` PDF pathname, `application/pdf`, a 5 GB maximum and a 15-minute expiry.
- Multipart uploads retry failed parts rather than restarting the entire PDF transfer. The UI reports upload progress, then independently verifies the private Blob metadata and PDF header before creating the revision in Neon.
- Local development can upload to Blob, but Vercel's completion callback cannot reach `localhost`; test the complete callback flow on a deployed Preview URL or configure a secure HTTPS tunnel for local development.
- The upload registration service independently checks the private Blob metadata and PDF header before saving the revision. New revisions are marked `PRIVATE` in Neon.
- The public catalogue contains only same-origin reader URLs, never direct Blob URLs.
- The PDF endpoint requires an authorised viewer session and forwards HTTP Range requests to Blob.
- Existing public revisions are listed on **Admin → Private PDF storage**.
- The migration copies one PDF at a time as a stream, verifies the private copy's path, content type and size, then updates Neon.
- The old public object is deliberately not deleted during the copy operation. After checking the private copy, the administrator can explicitly delete the old public object from the same page.
- Do not remove the public token until every legacy public copy has been deleted and verified.

## Important

A private Blob store protects the file URL itself. The application still has to authorise each viewer request; a valid Blob token is not an end-user permission. The reader route checks the viewer's active account on every request.

Removing the download control and using `Content-Disposition: inline` discourages casual downloading, but cannot stop an authorised viewer from capturing bytes that their browser has received (for example through developer tools, a network proxy or screenshots). Do not describe browser-based PDF viewing as DRM or absolute download prevention.
