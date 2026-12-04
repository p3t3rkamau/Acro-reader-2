import Link from 'next/link';
import ResendVerificationForm from './ResendVerificationForm';
import styles from '../admin/admin.module.scss';

type Props = {
  searchParams: Promise<{ status?: string }>;
};

export default async function VerifyEmailPage({ searchParams }: Props) {
  const { status } = await searchParams;

  const content = status === 'success'
    ? {
        title: 'Email verified.',
        description: 'Your email address has been confirmed. You can now sign in with your AcroReader account.',
      }
    : status === 'error'
      ? {
          title: 'Verification unavailable.',
          description: 'We could not verify your email right now. Please try the link again or request a new one.',
        }
      : status === 'invalid'
        ? {
            title: 'Link expired or invalid.',
            description: 'Verification links can only be used once and expire after 30 minutes. Request a new link below.',
          }
        : {
            title: 'Check your email.',
            description: 'Open the verification link sent to your email address. If it has expired, you can request another one.',
          };

  return (
    <main className={styles.shell}>
      <section className={styles.panel}>
        <Link href="/" className={styles.brand}>ACRO<span>READER</span></Link>
        <p className={styles.eyebrow}>EMAIL VERIFICATION</p>
        <h1>{content.title}</h1>
        <p className={styles.intro}>{content.description}</p>
        {status !== 'success' && <ResendVerificationForm />}
        <Link href="/login" className={styles.back}>Continue to sign in</Link>
      </section>
    </main>
  );
}
