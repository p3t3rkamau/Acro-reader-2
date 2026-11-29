'use client';

import { useState, type FormEvent } from 'react';
import styles from '../admin/admin.module.scss';

export default function ResendVerificationForm() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    setError('');

    try {
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: String(form.get('email') ?? '') }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not resend the email.');
      setMessage(result.message ?? 'If the account needs verification, a new link will be sent.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not resend the email.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>
        Email address
        <input name="email" type="email" autoComplete="email" required maxLength={320} />
      </label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Resend verification email'}</button>
    </form>
  );
}
