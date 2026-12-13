import 'server-only';

import { head } from '@vercel/blob';
import { prisma } from '@/lib/db/prisma';
import { isCategoryAvailableForVariants } from '@/lib/server/category-applicability';
import {
  adminUploadMetadataSchema,
  uploadedBlobSchema,
} from '@/lib/validation/adminUpload';

const uploadSchema = adminUploadMetadataSchema.extend({
  pathname: uploadedBlobSchema.shape.pathname,
});

function createDocumentSlug(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);

  if (!slug) throw new Error('The document title cannot be converted into a valid slug.');
  return slug;
}

async function verifyPdfHeader(url: string, token: string): Promise<void> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Range: 'bytes=0-1023' },
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });

  if ((response.status !== 200 && response.status !== 206) || !response.body) {
    throw new Error('The uploaded file could not be read for PDF verification.');
  }

  const reader = response.body.getReader();
  try {
    const { value } = await reader.read();
    const header = new TextDecoder().decode(value?.slice(0, 1024) ?? new Uint8Array());
    if (!header.includes('%PDF-')) throw new Error('The uploaded file does not contain a valid PDF header.');
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function registerPublicDocument(input: unknown, uploadedById?: string | null) {
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) {
    console.error('[AcroReader] Invalid document metadata:', parsed.error.flatten());
    throw new Error('The document details are invalid.');
  }

  const data = parsed.data;
  const effectiveDate = new Date(data.effectiveDate + 'T00:00:00.000Z');
  if (
    Number.isNaN(effectiveDate.getTime()) ||
    effectiveDate.toISOString().slice(0, 10) !== data.effectiveDate
  ) {
    throw new Error('Enter a valid effective date.');
  }

  const blobToken = process.env.ACROR_READ_WRITE_TOKEN;
  if (!blobToken) {
    console.error('[AcroReader] ACROR_READ_WRITE_TOKEN is not configured.');
    throw new Error('Private Blob storage is not configured.');
  }

  let blob;
  try {
    blob = await head(data.pathname, { token: blobToken });
  } catch (error) {
    console.error('[AcroReader] Private Blob verification failed:', error);
    throw new Error('The PDF was uploaded, but private Blob verification failed. The file remains in storage.');
  }

  let blobHost = '';
  try {
    blobHost = new URL(blob.url).hostname;
  } catch {
    throw new Error('The private Blob URL is invalid.');
  }

  if (
    blob.pathname !== data.pathname ||
    !blobHost.endsWith('.private.blob.vercel-storage.com') ||
    blob.contentType !== 'application/pdf'
  ) {
    throw new Error('The uploaded file could not be verified in private PDF storage.');
  }

  await verifyPdfHeader(blob.url, blobToken);

  const [category, variants] = await Promise.all([
    prisma.documentCategory.findFirst({
      where: { id: data.categoryId, isActive: true },
      select: { id: true },
    }),
    prisma.aircraftVariant.findMany({
      where: {
        id: { in: data.variantIds },
        isActive: true,
        model: { isActive: true, manufacturer: { isActive: true } },
      },
      select: { id: true },
    }),
  ]);

  if (!category) throw new Error('The selected document folder is not available.');
  if (variants.length !== new Set(data.variantIds).size) {
    throw new Error('One or more selected aircraft variants are unavailable.');
  }
  if (!await isCategoryAvailableForVariants(category.id, variants.map((variant) => variant.id))) {
    throw new Error('The selected folder is not available for every selected aircraft variant. Choose an applicable folder or adjust the aircraft selection.');
  }

  const slug = createDocumentSlug(data.title);

  return prisma.$transaction(async (tx) => {
    // Idempotency: if the browser retries after a timeout, never create a duplicate revision.
    const existingRevision = await tx.documentRevision.findUnique({
      where: { storagePath: data.pathname },
    });
    if (existingRevision) return existingRevision;

    const variantIds = variants.map((variant) => variant.id);
    let document = data.referenceNumber
      ? await tx.document.findFirst({
          where: { referenceNumber: data.referenceNumber, categoryId: category.id },
        })
      : await tx.document.findFirst({
          where: {
            title: data.title,
            categoryId: category.id,
            variants: { some: { variantId: { in: variantIds } } },
          },
        });

    if (!document) {
      document = await tx.document.create({
        data: {
          categoryId: category.id,
          slug,
          title: data.title,
          referenceNumber: data.referenceNumber,
        },
      });
    } else {
      document = await tx.document.update({
        where: { id: document.id },
        data: {
          title: data.title,
          referenceNumber: data.referenceNumber ?? document.referenceNumber,
        },
      });
    }

    await tx.documentAircraftVariant.createMany({
      data: variantIds.map((variantId) => ({ documentId: document!.id, variantId })),
      skipDuplicates: true,
    });

    // Manufacturer revision labels can repeat. Each upload gets a separate
    // internal version, while the manufacturer revision remains unchanged.
    const latestVersion = await tx.documentRevision.aggregate({
      where: { documentId: document.id, revision: data.revision },
      _max: { versionNumber: true },
    });
    const versionNumber = (latestVersion._max.versionNumber ?? 0) + 1;

    // Every upload starts as a private draft. Publishing is a separate,
    // deliberate admin action from the revision history screen.
    return tx.documentRevision.create({
      data: {
        documentId: document.id,
        uploadedById: uploadedById ?? null,
        revision: data.revision,
        versionNumber,
        effectiveDate,
        status: 'DRAFT',
        storagePath: blob.pathname,
        fileUrl: blob.url,
        storageVisibility: 'PRIVATE',
        sizeBytes: BigInt(blob.size),
        originalFileName: data.originalFileName,
        mimeType: 'application/pdf',
        publishedAt: data.publicationStatus === 'PUBLISHED' ? new Date() : null,
      },
    });
  });
}
