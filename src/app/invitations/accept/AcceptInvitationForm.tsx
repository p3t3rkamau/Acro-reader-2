'use client';

import { useState } from 'react';
import styles from '../../admin/admin.module.scss';

export default function AcceptInvitationForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function accept() {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/auth/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Could not accept the invitation.');
      setMessage(result.message ?? 'Invitation accepted.');
      window.location.assign('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not accept the invitation.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}
      <button type="button" onClick={accept} disabled={busy}>
        {busy ? 'Accepting invitation…' : 'Accept invitation'}
      </button>
    </div>
  );
}
