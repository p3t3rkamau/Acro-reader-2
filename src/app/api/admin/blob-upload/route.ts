import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '../../../../../auth';

export const runtime = 'nodejs';

const MAX_PDF_SIZE = 5 * 1024 * 1024 * 1024;
const pathnameSchema = z.string()
  .min(1)
  .max(500)
  .regex(/^acroreader\\/[0-9a-f-]{36}-[a-zA-Z0-9._-]{1,160}\\.pdf$/i);

export async function POST(request: Request) {
  const privateToken = process.env.ACROR_READ_WRITE_TOKEN;
  if (!privateToken) {
    console.error('[AcroReader] ACROR_READ_WRITE_TOKEN is not configured.');
    return NextResponse.json({ error: 'Private Blob storage is not configured.' }, { status: 503 });
  }

  try {
    const body = (await request.json()) as HandleUploadBody;
    const jsonResponse = await handleUpload({
      body,
      request,
      token: privateToken,
      onBeforeGenerateToken: async (pathname) => {
        // The browser requests a short-lived token only after the admin session
        // is checked here. Completion callbacks are authenticated by handleUpload.
        const session = await auth();
        if (session?.user?.role !== 'ADMIN') {
          throw new Error('Administrator access required.');
        }

        if (!pathnameSchema.safeParse(pathname).success) {
          throw new Error('The private PDF upload path is invalid.');
        }

        return {
          allowedContentTypes: ['application/pdf'],
          maximumSizeInBytes: MAX_PDF_SIZE,
          addRandomSuffix: false,
          validUntil: Date.now() + 15 * 60 * 1000,
        };
      },
      onUploadCompleted: async ({ blob }) => {
        // Catalogue registration remains a separate authenticated, idempotent
        // request after the browser confirms the multipart upload has completed.
        // handleUpload verifies the signed completion callback before reaching here.
        if (!pathnameSchema.safeParse(blob.pathname).success) {
          throw new Error('The completed private PDF path is invalid.');
        }
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not process the private PDF upload.';
    console.error('[AcroReader] Private Blob client upload failed:', message);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
