import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '../../../../../auth';
import { prisma } from '@/lib/db/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  entityType: z.string().trim().min(1).max(80).optional(),
  action: z.string().trim().min(1).max(100).optional(),
});

export async function GET(request: Request) {
  const session = await auth();
  if (session?.user?.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 401 });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    cursor: url.searchParams.get('cursor') ?? undefined,
    limit: url.searchParams.get('limit') ?? undefined,
    entityType: url.searchParams.get('entityType') ?? undefined,
    action: url.searchParams.get('action') ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: 'Invalid audit filters.' }, { status: 400 });

  const { cursor, limit, entityType, action } = parsed.data;
  const events = await prisma.auditEvent.findMany({
    where: {
      ...(entityType ? { entityType } : {}),
      ...(action ? { action } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
  });

  const hasMore = events.length > limit;
  const page = hasMore ? events.slice(0, limit) : events;
  return NextResponse.json({
    events: page,
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
  });
}
