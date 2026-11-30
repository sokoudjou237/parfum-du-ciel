'use client';

import * as React from 'react';
import type { SuiviFormState } from '@/app/(storefront)/suivi/actions';
import { SuiviDetail, SuiviNeutre } from './suivi-detail';

const inputClass =
  'block min-h-11 w-full rounded-[8px] border border-[#E4E2DD] bg-white px-3 text-base';
const buttonClass =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-[#18181B] px-6 text-base text-white';

const INITIAL: SuiviFormState = { status: 'idle' };

export type SuiviAction = (
  previous: SuiviFormState,
  formData: FormData,
) => Promise<SuiviFormState>;

function Feedback({ state }: { state: SuiviFormState }) {
  if (state.status === 'neutral') {
    return <SuiviNeutre />;
  }
  if (state.status === 'rate_limited') {
    return <SuiviNeutre rateLimited />;
  }
  if (state.status === 'error') {
    return (
      <p role="status" aria-live="polite">
        Service momentanément indisponible. Réessayez dans quelques instants.
      </p>
    );
  }
  return <div aria-live="polite" />;
}

export function SuiviRecherche({ submitAction }: { submitAction: SuiviAction }) {
  const [state, action, pending] = React.useActionState(submitAction, INITIAL);
  const [orderNumber, setOrderNumber] = React.useState('');
  const [secondary, setSecondary] = React.useState('');
  if (state.status === 'verified') {
    return <SuiviDetail detail={state.detail} />;
  }
  return (
    <div className="space-y-6">
      <form action={action} className="space-y-4" data-suivi="search-form">
        <div className="space-y-1">
          <label htmlFor="suivi-order-number" className="block font-medium">
            Numéro de commande
          </label>
          <input
            id="suivi-order-number"
            name="orderNumber"
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            type="text"
            required
            autoComplete="off"
            placeholder="CMD-2026-XXXXXXXXXX"
            className={inputClass}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="suivi-secondary" className="block font-medium">
            Email ou code postal de livraison
          </label>
          <input
            id="suivi-secondary"
            name="secondary"
            value={secondary}
            onChange={(event) => setSecondary(event.target.value)}
            type="text"
            required
            autoComplete="off"
            className={inputClass}
          />
        </div>
        <button type="submit" disabled={pending} className={buttonClass}>
          Suivre ma commande
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}

export function SuiviVerification({
  token,
  submitAction,
}: {
  token: string;
  submitAction: SuiviAction;
}) {
  const [state, action, pending] = React.useActionState(submitAction, INITIAL);
  const [secondary, setSecondary] = React.useState('');
  if (state.status === 'verified') {
    return <SuiviDetail detail={state.detail} />;
  }
  return (
    <div className="space-y-4">
      <p>
        Pour afficher votre adresse, les consignes de retrait et votre reçu, confirmez votre
        email ou votre code postal de livraison.
      </p>
      <form action={action} className="space-y-4" data-suivi="verify-form">
        <input type="hidden" name="token" value={token} />
        <div className="space-y-1">
          <label htmlFor="suivi-verify-secondary" className="block font-medium">
            Email ou code postal de livraison
          </label>
          <input
            id="suivi-verify-secondary"
            name="secondary"
            value={secondary}
            onChange={(event) => setSecondary(event.target.value)}
            type="text"
            required
            autoComplete="off"
            className={inputClass}
          />
        </div>
        <button type="submit" disabled={pending} className={buttonClass}>
          Vérifier
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}
