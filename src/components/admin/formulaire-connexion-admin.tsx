'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CALM_RATE_LIMIT =
  'Trop de tentatives. Merci de patienter quelques minutes avant de réessayer.';
const CALM_UNAVAILABLE = 'Service momentanément indisponible. Réessayez dans quelques instants.';
const CALM_INVALID_CREDENTIALS = 'Identifiants incorrects.';

export function FormulaireConnexionAdmin() {
  const router = useRouter();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    setPending(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/admin/auth/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      if (!response.ok) {
        if (response.status === 429) {
          setErrorMessage(CALM_RATE_LIMIT);
        } else if (response.status >= 500) {
          setErrorMessage(CALM_UNAVAILABLE);
        } else {
          setErrorMessage(CALM_INVALID_CREDENTIALS);
        }
        return;
      }

      router.push('/admin');
      router.refresh();
    } catch {
      setErrorMessage(CALM_UNAVAILABLE);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-6"
      data-admin="signin-form"
    >
      <div className="space-y-1">
        <label htmlFor="admin-email" className="block text-sm font-semibold text-[#18181B]">
          Adresse email
        </label>
        <Input
          id="admin-email"
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="admin-password" className="block text-sm font-semibold text-[#18181B]">
          Mot de passe
        </label>
        <Input
          id="admin-password"
          name="password"
          type="password"
          required
          maxLength={128}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      <p
        aria-live="polite"
        data-admin="signin-message"
        className="min-h-[1.25rem] text-sm text-[#B91C1C]"
      >
        {errorMessage ?? ''}
      </p>

      <Button type="submit" disabled={pending} size="lg" className="w-full">
        Se connecter à l’administration
      </Button>
    </form>
  );
}
