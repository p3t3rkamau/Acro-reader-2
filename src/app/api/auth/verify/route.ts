import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { hashOneTimeToken } from '@/lib/auth/tokens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const tokenSchema = z.string().min(32).max(128);

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = tokenSchema.safeParse(url.searchParams.get('token') ?? '');
  if (!parsed.success) {
    return NextResponse.redirect(new URL('/verify-email?status=invalid', request.url));
  }

  const tokenHash = hashOneTimeToken(parsed.data);
  const now = new Date();

  try {
    const verified = await prisma.$transaction(async (tx) => {
      const record = await tx.emailVerificationToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, expiresAt: true, consumedAt: true },
      });

      if (!record || record.consumedAt || record.expiresAt <= now) return false;

      const consumed = await tx.emailVerificationToken.updateMany({
        where: {
          id: record.id,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) return false;

      const user = await tx.user.findUnique({
        where: { id: record.userId },
        select: { id: true, status: true, emailVerified: true },
      });
      if (!user || user.status !== 'ACTIVE') return false;

      if (!user.emailVerified) {
        await tx.user.update({
          where: { id: user.id },
          data: { emailVerified: now },
        });
      }

      await tx.emailVerificationToken.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: now },
      });

      return true;
    });

    return NextResponse.redirect(new URL(
      verified ? '/verify-email?status=success' : '/verify-email?status=invalid',
      request.url,
    ));
  } catch (error) {
    console.error('[AcroReader] Email verification failed:', error);
    return NextResponse.redirect(new URL('/verify-email?status=error', request.url));
  }
}
