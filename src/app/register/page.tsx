import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '../../../auth';
import RegisterForm from './RegisterForm';
import styles from '../admin/admin.module.scss';

export default async function RegisterPage() {
  const session = await auth();
  const registrationEnabled = process.env.PUBLIC_REGISTRATION_ENABLED === 'true';
  if (session?.user?.role === 'ADMIN') redirect('/admin');
  if (session?.user?.role === 'VIEWER') redirect('/');

  return (
    <main className={styles.shell}>
      <section className={styles.panel}>
        <Link href="/" className={styles.brand}>ACRO<span>READER</span></Link>
        <p className={styles.eyebrow}>CREATE YOUR ACCOUNT</p>
        {registrationEnabled ? (
          <>
            <h1>Join AcroReader.</h1>
            <p className={styles.intro}>Create an account to prepare for access to authorised aviation documentation. You must verify your email before signing in.</p>
            <RegisterForm />
            <Link href="/login" className={styles.back}>Already have an account? Sign in</Link>
          </>
        ) : (
          <>
            <h1>Registration is closed.</h1>
            <p className={styles.intro}>New account registration is not currently enabled. Contact your organisation administrator if you need access.</p>
            <Link href="/login" className={styles.back}>Back to sign in</Link>
          </>
        )}
      </section>
    </main>
  );
}
