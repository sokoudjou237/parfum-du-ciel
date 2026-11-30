'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authClient } from '@/lib/auth-client';

const MIN_PASSWORD_LENGTH = 8;

type Mode = 'signin' | 'signup' | 'forgot';

const CALM_RATE_LIMIT =
  'Trop de tentatives. Merci de patienter quelques minutes avant de réessayer.';
const CALM_UNAVAILABLE = 'Service momentanément indisponible. Réessayez dans quelques instants.';

interface AuthError {
  status?: number;
  code?: string;
}

function messageFor(mode: Mode, error: AuthError): string {
  if (error.status === 429) {
    return CALM_RATE_LIMIT;
  }
  if (error.status && error.status >= 500) {
    return CALM_UNAVAILABLE;
  }
  if (mode === 'signin') {
    return 'Email ou mot de passe incorrect.';
  }
  // Same calm wording whatever the reason (existing account included).
  return 'Impossible de créer ce compte avec ces informations. Si vous avez déjà un compte, connectez-vous ou réinitialisez votre mot de passe.';
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-base font-medium">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-[#52525B]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function FormulaireConnexion() {
  const router = useRouter();
  const [mode, setMode] = React.useState<Mode>('signin');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<{ kind: 'error' | 'info'; text: string } | null>(
    null,
  );

  function switchMode(next: Mode) {
    setMode(next);
    setMessage(null);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (mode === 'signup' && name.trim().length === 0) {
      setMessage({ kind: 'error', text: 'Merci de renseigner votre prénom.' });
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      if (mode === 'forgot') {
        const result = await authClient.requestPasswordReset({ email: email.trim() });
        if (result.error && (result.error.status === 429 || (result.error.status ?? 0) >= 500)) {
          setMessage({ kind: 'error', text: messageFor(mode, result.error) });
        } else {
          // Identical answer whether or not an account exists.
          setMessage({
            kind: 'info',
            text: 'Si un compte existe pour cette adresse, un email de réinitialisation vient de lui être envoyé. Le lien est valable 1 heure.',
          });
        }
        return;
      }

      const result =
        mode === 'signup'
          ? await authClient.signUp.email({
              name: name.trim(),
              email: email.trim(),
              password,
            })
          : await authClient.signIn.email({ email: email.trim(), password });

      if (result.error) {
        setMessage({ kind: 'error', text: messageFor(mode, result.error) });
        return;
      }
      router.push('/compte');
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: CALM_UNAVAILABLE });
    } finally {
      setPending(false);
    }
  }

  const title =
    mode === 'signup'
      ? 'Créer un compte'
      : mode === 'forgot'
        ? 'Mot de passe oublié'
        : 'Se connecter';

  return (
    <div className="space-y-6">
      {mode !== 'forgot' ? (
        <div className="flex gap-2" role="group" aria-label="Choisir une action">
          <Button
            type="button"
            variant={mode === 'signin' ? 'default' : 'outline'}
            aria-pressed={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className="flex-1"
            data-account="tab-signin"
          >
            Connexion
          </Button>
          <Button
            type="button"
            variant={mode === 'signup' ? 'default' : 'outline'}
            aria-pressed={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className="flex-1"
            data-account="tab-signup"
          >
            Créer un compte
          </Button>
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="space-y-4" data-account={`form-${mode}`}>
        <h2 className="text-xl font-semibold">{title}</h2>
        {mode === 'signup' ? (
          <Field id="compte-name" label="Prénom">
            <Input
              id="compte-name"
              name="name"
              type="text"
              required
              maxLength={80}
              autoComplete="given-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
        ) : null}
        <Field id="compte-email" label="Adresse email">
          <Input
            id="compte-email"
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        {mode !== 'forgot' ? (
          <Field
            id="compte-password"
            label="Mot de passe"
            hint={mode === 'signup' ? `${MIN_PASSWORD_LENGTH} caractères minimum.` : undefined}
          >
            <Input
              id="compte-password"
              name="password"
              type="password"
              required
              minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
              maxLength={128}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              aria-describedby={mode === 'signup' ? 'compte-password-hint' : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
        ) : null}

        <p
          aria-live="polite"
          data-account="message"
          className={
            message?.kind === 'error' ? 'text-base text-[#B91C1C]' : 'text-base text-[#18181B]'
          }
        >
          {message?.text ?? ''}
        </p>

        <Button type="submit" disabled={pending} size="lg" className="w-full sm:w-auto">
          {mode === 'signup'
            ? 'Créer mon compte'
            : mode === 'forgot'
              ? 'Envoyer le lien'
              : 'Me connecter'}
        </Button>
      </form>

      <div>
        {mode === 'forgot' ? (
          <Button type="button" variant="link" onClick={() => switchMode('signin')}>
            Retour à la connexion
          </Button>
        ) : (
          <Button
            type="button"
            variant="link"
            onClick={() => switchMode('forgot')}
            data-account="forgot-link"
          >
            Mot de passe oublié ?
          </Button>
        )}
      </div>
    </div>
  );
}
