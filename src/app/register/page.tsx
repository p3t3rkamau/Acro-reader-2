import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '../../../auth';
import RegisterForm from './RegisterForm';
import styles from '../admin/admin.module.scss';

export default async function RegisterPage() {
  const session = await auth();
  if (session?.user?.role === 'ADMIN') redirect('/admin');
  if (session?.user?.role === 'VIEWER') redirect('/');

  return (
    <main className={styles.shell}>
      <section className={styles.panel}>
        <Link href="/" className={styles.brand}>ACRO<span>READER</span></Link>
        <p className={styles.eyebrow}>CREATE YOUR ACCOUNT</p>
        <h1>Join AcroReader.</h1>
        <p className={styles.intro}>Create an account to prepare for access to authorised aviation documentation. You must verify your email before signing in.</p>
        <RegisterForm />
        <Link href="/login" className={styles.back}>Already have an account? Sign in</Link>
      </section>
    </main>
  );
}
