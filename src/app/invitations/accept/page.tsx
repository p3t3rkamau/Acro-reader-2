import Link from 'next/link';
import { auth } from '../../../../auth';
import { prisma } from '@/lib/db/prisma';
import { hashOneTimeToken } from '@/lib/auth/tokens';
import AcceptInvitationForm from './AcceptInvitationForm';
import styles from '../../admin/admin.module.scss';

type Props = { searchParams: Promise<{ token?: string }> };

export default async function AcceptInvitationPage({ searchParams }: Props) {
  const [{ token }, session] = await Promise.all([searchParams, auth()]);
  const validToken = typeof token === 'string' && token.length >= 32 && token.length <= 128
    ? token
    : null;

  const invitation = validToken
    ? await prisma.organizationInvitation.findUnique({
        where: { tokenHash: hashOneTimeToken(validToken) },
        select: {
          email: true,
          role: true,
          expiresAt: true,
          acceptedAt: true,
          revokedAt: true,
          organization: { select: { name: true } },
        },
      })
    : null;

  const usable = Boolean(
    invitation &&
    !invitation.acceptedAt &&
    !invitation.revokedAt &&
    invitation.expiresAt > new Date(),
  );

  const returnTo = validToken
    ? `/invitations/accept?token=${encodeURIComponent(validToken)}`
    : '/';

  return (
    <main className={styles.shell}>
      <section className={styles.panel}>
        <Link href="/" className={styles.brand}>ACRO<span>READER</span></Link>
        <p className={styles.eyebrow}>ORGANISATION INVITATION</p>
        {!usable || !invitation ? (
          <>
            <h1>Invitation unavailable.</h1>
            <p className={styles.intro}>This invitation may have expired, been revoked or already been used. Ask the organisation administrator to send a new invitation.</p>
          </>
        ) : (
          <>
            <h1>You're invited.</h1>
            <p className={styles.intro}>You have been invited to join <strong>{invitation.organization.name}</strong> as <strong>{invitation.role.toLowerCase()}</strong>, using <strong>{invitation.email}</strong>.</p>
            {session?.user?.role === 'VIEWER' ? (
              <AcceptInvitationForm token={validToken!} />
            ) : (
              <>
                <p className={styles.intro}>Sign in with the invited email address to accept this invitation. If you do not have an account yet, register and verify this email first.</p>
                <Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`} className={styles.back}>Sign in to continue</Link>
                <Link href="/register" className={styles.back}>Create an account</Link>
              </>
            )}
          </>
        )}
        <Link href="/" className={styles.back}>← Back to AcroReader</Link>
      </section>
    </main>
  );
}
