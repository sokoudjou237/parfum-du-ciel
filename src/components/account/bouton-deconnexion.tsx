'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function BoutonDeconnexion() {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onClick() {
    setPending(true);
    setError(null);
    try {
      const result = await authClient.signOut();
      if (result?.error) {
        throw new Error('signout');
      }
      router.push('/connexion');
      router.refresh();
    } catch {
      setError('La déconnexion a échoué. Veuillez réessayer.');
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        onClick={onClick}
        disabled={pending}
        data-account="signout"
      >
        Se déconnecter
      </Button>
      <p aria-live="polite" className="text-sm text-[#B91C1C]" data-account="signout-error">
        {error ?? ''}
      </p>
    </div>
  );
}
