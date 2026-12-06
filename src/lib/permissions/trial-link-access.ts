import 'server-only';

import { createHash } from 'node:crypto';
import { prisma } from '@/lib/db/prisma';

export function hashTrialToken(token: string) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export async function getTrialLinkAccess(token: string, documentId: string, revisionId: string) {
  // Trial tokens are 32 random bytes encoded as base64url (43 characters).
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;

  return prisma.documentShareLink.findFirst({
    where: {
      tokenHash: hashTrialToken(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      items: { some: { documentId, revisionId } },
    },
    select: {
      id: true,
      allowPrint: true,
      allowDownload: true,
      expiresAt: true,
    },
  });
}
