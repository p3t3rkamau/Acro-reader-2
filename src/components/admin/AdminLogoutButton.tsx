'use client';

import { signOut } from 'next-auth/react';
import { Button, Icon } from './ui';

export default function AdminLogoutButton() {
  return (
    <Button variant="secondary" size="sm" onClick={() => signOut({ redirectTo: '/' })}>
      <Icon name="logout" />Sign out
    </Button>
  );
}
