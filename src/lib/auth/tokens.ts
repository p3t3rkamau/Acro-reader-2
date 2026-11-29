import 'server-only';

import { createHash, randomBytes } from 'node:crypto';

export function createOneTimeToken(ttlMinutes = 30) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  return { token, tokenHash, expiresAt };
}

export function hashOneTimeToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
