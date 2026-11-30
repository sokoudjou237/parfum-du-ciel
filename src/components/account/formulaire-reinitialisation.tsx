'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authClient } from '@/lib/auth-client';

const MIN_PASSWORD_LENGTH = 8;

export function FormulaireReinitialisation({ token }: { token: string | null }) {
  const [password, setPassword] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  if (!token) {
    return (
      <div className="space-y-4">
        <p aria-live="polite">
          Ce lien de réinitialisation est invalide ou a expiré. Vous pouvez en demander un nouveau.
        </p>
        <Button asChild variant="outline">
          <Link href="/connexion">Retour à la connexion</Link>
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-4">
        <p aria-live="polite" data-account="reset-done">
          Votre mot de passe a été mis à jour. Vous pouvez maintenant vous connecter.
        </p>
        <Button asChild>
          <Link href="/connexion">Me connecter</Link>
        </Button>
      </div>
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !token) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setError(
          result.error.status === 429
            ? 'Trop de tentatives. Merci de patienter quelques minutes avant de réessayer.'
            : 'Ce lien est invalide ou a expiré. Demandez un nouveau lien depuis la page de connexion.',
        );
        return;
      }
      setDone(true);
    } catch {
      setError('Service momentanément indisponible. Réessayez dans quelques instants.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" data-account="form-reset">
      <div className="space-y-1">
        <label htmlFor="reset-password" className="block text-base font-medium">
          Nouveau mot de passe
        </label>
        <Input
          id="reset-password"
          name="password"
          type="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={128}
          autoComplete="new-password"
          aria-describedby="reset-password-hint"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <p id="reset-password-hint" className="text-sm text-[#52525B]">
          {MIN_PASSWORD_LENGTH} caractères minimum.
        </p>
      </div>
      <p aria-live="polite" className="text-base text-[#B91C1C]">
        {error ?? ''}
      </p>
      <Button type="submit" disabled={pending} size="lg" className="w-full sm:w-auto">
        Enregistrer le mot de passe
      </Button>
    </form>
  );
}
