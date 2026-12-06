import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '../../../../../auth';
import { prisma } from '@/lib/db/prisma';
import { recordAuditEvent } from '@/lib/audit/record-audit-event';
import { hashTrialToken } from '@/lib/permissions/trial-link-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  label: z.string().trim().min(2).max(120),
  expiresAt: z.string().datetime({ offset: true }),
  items: z.array(z.object({
    documentId: z.string().min(1),
    revisionId: z.string().min(1),
  })).min(1).max(25),
}).superRefine((value, context) => {
  const ids = value.items.map((item) => item.documentId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Select each document only once.', path: ['items'] });
  }
});

async function adminSession() {
  const session = await auth();
  return session?.user?.role === 'ADMIN' ? session : null;
}

export async function GET() {
  if (!await adminSession()) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  }

  const links = await prisma.documentShareLink.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      label: true,
      createdByEmail: true,
      expiresAt: true,
      revokedAt: true,
      allowPrint: true,
      allowDownload: true,
      createdAt: true,
      items: {
        select: {
          document: { select: { id: true, title: true } },
          revision: { select: { revision: true } },
        },
      },
    },
  });

  return NextResponse.json({ links }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const actor = await adminSession();
  if (!actor) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: 'A valid JSON request is required.' }, { status: 400 });
  }

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'The trial link details are invalid.' }, { status: 400 });
  }

  const expiresAt = new Date(parsed.data.expiresAt);
  if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= new Date()) {
    return NextResponse.json({ error: 'Choose an expiry date and time in the future.' }, { status: 400 });
  }

  for (const item of parsed.data.items) {
    const revision = await prisma.documentRevision.findFirst({
      where: {
        id: item.revisionId,
        documentId: item.documentId,
        status: 'PUBLISHED',
        storageVisibility: 'PRIVATE',
        storagePath: { not: null },
        fileUrl: { not: null },
        document: { is: { archivedAt: null } },
      },
      select: { id: true },
    });
    if (!revision) {
      return NextResponse.json({
        error: 'Every selected document must have an active, published revision stored in private Blob storage.',
      }, { status: 409 });
    }
  }

  const token = randomBytes(32).toString('base64url');
  const link = await prisma.documentShareLink.create({
    data: {
      tokenHash: hashTrialToken(token),
      label: parsed.data.label,
      createdByEmail: actor.user.email ?? null,
      expiresAt,
      allowPrint: false,
      allowDownload: false,
      items: {
        create: parsed.data.items.map((item) => ({
          documentId: item.documentId,
          revisionId: item.revisionId,
        })),
      },
    },
    select: { id: true, label: true, expiresAt: true },
  });

  await recordAuditEvent({
    actor: { id: actor.user.id, email: actor.user.email, role: actor.user.role },
    action: 'TRIAL_LINK_CREATED',
    entityType: 'trial_link',
    entityId: link.id,
    summary: 'A multi-document trial link was created.',
    metadata: { label: link.label, documentCount: parsed.data.items.length, expiresAt: link.expiresAt.toISOString() },
  });

  // The raw token is returned only once. Only its SHA-256 hash is persisted.
  return NextResponse.json({ success: true, link, path: `/trial/${token}` }, { status: 201 });
}

export async function DELETE(request: Request) {
  const actor = await adminSession();
  if (!actor) return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'A valid JSON request is required.' }, { status: 400 });
  }

  const parsed = z.object({ id: z.string().min(1) }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'A valid trial link ID is required.' }, { status: 400 });

  const result = await prisma.documentShareLink.updateMany({
    where: { id: parsed.data.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (!result.count) return NextResponse.json({ error: 'This trial link was not found or is already revoked.' }, { status: 404 });

  await recordAuditEvent({
    actor: { id: actor.user.id, email: actor.user.email, role: actor.user.role },
    action: 'TRIAL_LINK_REVOKED',
    entityType: 'trial_link',
    entityId: parsed.data.id,
    summary: 'A trial link was revoked by an administrator.',
  });

  return NextResponse.json({ success: true });
}
