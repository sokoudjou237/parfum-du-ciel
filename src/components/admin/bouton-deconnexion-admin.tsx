'use client';

import * as React from 'react';
import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function BoutonDeconnexionAdmin() {
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onClick() {
    if (pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await authClient.signOut();
      if (result?.error) {
        throw new Error('signout_failed');
      }
      router.push('/admin/connexion');
      router.refresh();
    } catch {
      setError('La déconnexion a échoué. Veuillez réessayer.');
      setPending(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Button
        type="button"
        variant="outline"
        onClick={onClick}
        disabled={pending}
        className="w-full justify-start rounded-[8px] border-[#71717A]"
        data-admin="signout"
      >
        <LogOut className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
        Se déconnecter
      </Button>
      <p aria-live="polite" className="text-xs text-[#B91C1C]" data-admin="signout-error">
        {error ?? ''}
      </p>
    </div>
  );
}
