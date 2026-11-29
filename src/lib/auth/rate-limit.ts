import 'server-only';

import { createHmac } from 'node:crypto';
import { prisma } from '@/lib/db/prisma';

type RateLimitResult = { allowed: boolean; remaining: number };

function bucketKey(scope: string, identity: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('AUTH_SECRET must be configured with at least 32 characters.');
  }
  return createHmac('sha256', secret).update(`${scope}: ${identity}`).digest('hex');
}

async function consumeBucket(key: string, limit: number, windowMs: number) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowMs);
  const rows = await prisma.$queryRaw<Array<{ hits: number }>>`
    INSERT INTO "auth_rate_limit_buckets" ("bucketKey", "hits", "windowStartedAt", "expiresAt")
    VALUES (${key}, 1, ${now}, ${expiresAt})
    ON CONFLICT ("bucketKey") DO UPDATE SET
      "hits" = CASE
        WHEN "auth_rate_limit_buckets"."expiresAt" <= ${now} THEN 1
        ELSE "auth_rate_limit_buckets"."hits" + 1
      END,
      "windowStartedAt" = CASE
        WHEN "auth_rate_limit_buckets"."expiresAt" <= ${now} THEN ${now}
        ELSE "auth_rate_limit_buckets"."windowStartedAt"
      END,
      "expiresAt" = CASE
        WHEN "auth_rate_limit_buckets"."expiresAt" <= ${now} THEN ${expiresAt}
        ELSE "auth_rate_limit_buckets"."expiresAt"
      END
    RETURNING "hits"
  `;

  const hits = Number(rows[0]?.hits ?? limit + 1);
  return { allowed: hits <= limit, remaining: Math.max(0, limit - hits) };
}

export async function enforceAuthRateLimit(
  request: Request,
  scope: string,
  email: string,
  options: { ipLimit?: number; emailLimit?: number; windowMs?: number } = {},
): Promise<RateLimitResult> {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  // Prefer the platform-provided client IP header; avoid trusting the first
  // forwarded value, which can be supplied by the original caller.
  const ip = request.headers.get('x-real-ip')?.trim() || forwarded || 'unknown';
  const windowMs = options.windowMs ?? 60 * 60 * 1000;

  const ipResult = await consumeBucket(
    bucketKey(`${scope}:ip`, ip),
    options.ipLimit ?? 5,
    windowMs,
  );
  const emailResult = await consumeBucket(
    bucketKey(`${scope}:email`, email.toLowerCase()),
    options.emailLimit ?? 3,
    windowMs,
  );

  // Delete expired buckets opportunistically to keep the table bounded.
  await prisma.authRateLimitBucket.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - windowMs) } },
  });

  return {
    allowed: ipResult.allowed && emailResult.allowed,
    remaining: Math.min(ipResult.remaining, emailResult.remaining),
  };
}
