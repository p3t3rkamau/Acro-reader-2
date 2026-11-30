import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextResponse } from 'next/server';
import { auth } from '../../../../../auth';

export const runtime = 'nodejs';

const MAX_PDF_SIZE = 5 * 1024 * 1024 * 1024;

function isAllowedUploadPath(pathname: string): boolean {
  const [folder, filename, ...extraSegments] = pathname.split('/');
  if (folder !== 'acroreader' || !filename || extraSegments.length > 0) return false;

  const uuid = filename.slice(0, 36);
  const safeFilename = filename.slice(37);
  return filename[36] === '-'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uuid)
    && /^[a-zA-Z0-9._-]{1,160}$/.test(safeFilename)
    && safeFilename.toLowerCase().endsWith('.pdf');
}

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
      onBeforeGenerateToken: async (pathname, _clientPayload, multipart) => {
        // The browser requests a short-lived token only after the admin session
        // is checked here. Completion callbacks are authenticated by handleUpload.
        const session = await auth();
        if (session?.user?.role !== 'ADMIN') {
          throw new Error('Administrator access required.');
        }

        if (!multipart) {
          throw new Error('Multipart PDF uploads are required.');
        }
        if (!isAllowedUploadPath(pathname)) {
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
        // request after the browser confirms multipart upload completion.
        // handleUpload verifies the signed completion callback before reaching here.
        if (!isAllowedUploadPath(blob.pathname)) {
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
