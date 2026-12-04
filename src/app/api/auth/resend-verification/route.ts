import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db/prisma';
import { enforceAuthRateLimit } from '@/lib/auth/rate-limit';
import { createOneTimeToken } from '@/lib/auth/tokens';
import { assertEmailConfigured, sendVerificationEmail } from '@/lib/email/send-email';

export const runtime = 'nodejs';

const schema = z.object({ email: z.string().trim().email().max(320) });
const genericMessage = 'If an active unverified account exists for that address, a new verification link will be sent.';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });

  const email = parsed.data.email.toLowerCase();
  try {
    const limit = await enforceAuthRateLimit(request, 'resend-verification', email, {
      ipLimit: 5,
      emailLimit: 3,
      windowMs: 60 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, {
        status: 429,
        headers: { 'Retry-After': '3600' },
      });
    }

    assertEmailConfigured();
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true, status: true, emailVerified: true },
    });

    if (user && user.status === 'ACTIVE' && !user.emailVerified) {
      const token = createOneTimeToken(30);
      await prisma.$transaction(async (tx) => {
        await tx.emailVerificationToken.deleteMany({
          where: { userId: user.id, consumedAt: null },
        });
        await tx.emailVerificationToken.create({
          data: { userId: user.id, tokenHash: token.tokenHash, expiresAt: token.expiresAt },
        });
      });
      await sendVerificationEmail(user.email, user.name, token.token);
    }

    return NextResponse.json({ success: true, message: genericMessage });
  } catch (error) {
    console.error('[AcroReader] Verification resend failed:', error);
    return NextResponse.json({ error: 'We could not send a verification email right now.' }, { status: 503 });
  }
}
