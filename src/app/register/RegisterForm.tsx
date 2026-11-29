'use client';

import { useState, type FormEvent } from 'react';
import styles from '../admin/admin.module.scss';

export default function RegisterForm() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setMessage('');
    setError('');

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(form.get('name') ?? ''),
          email: String(form.get('email') ?? ''),
          password: String(form.get('password') ?? ''),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Registration failed.');
      formElement.reset();
      setMessage(result.message ?? 'Check your email for a verification link.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Registration failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>
        Full name
        <input name="name" type="text" autoComplete="name" maxLength={120} />
      </label>
      <label>
        Email address
        <input name="email" type="email" autoComplete="email" required maxLength={320} />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={200} required />
        <small>Use at least 12 characters.</small>
      </label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}
      <button type="submit" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </button>
      <small>Creating an account does not automatically grant access to any organisation or aircraft manuals.</small>
    </form>
  );
}
