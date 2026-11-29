import 'server-only';

import argon2 from 'argon2';
import { prisma } from '@/lib/db/prisma';
import { createOneTimeToken } from '@/lib/auth/tokens';
import { assertEmailConfigured, sendVerificationEmail } from '@/lib/email/send-email';

export async function registerViewer(input: { name?: string; email: string; password: string }) {
  assertEmailConfigured();

  const email = input.email.trim().toLowerCase();
  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const verification = createOneTimeToken(30);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name?.trim() || null,
        email,
        passwordHash,
        status: 'ACTIVE',
        emailVerified: null,
      },
      select: { id: true, email: true, name: true },
    });

    await tx.emailVerificationToken.create({
      data: {
        userId: created.id,
        tokenHash: verification.tokenHash,
        expiresAt: verification.expiresAt,
      },
    });

    return created;
  });

  // If delivery fails, the unverified account and token remain so the resend
  // endpoint can safely issue a replacement without exposing account existence.
  await sendVerificationEmail(user.email, user.name, verification.token);
  return { email: user.email };
}
