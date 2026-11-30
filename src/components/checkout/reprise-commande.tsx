'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import {
  CHECKOUT_RESUME_STORAGE_KEY,
  type ResumeBuyerFormState,
} from '@/lib/checkout-resume';
import { writeStoredCart } from '@/lib/cart-storage';

export interface RepriseLine {
  productId: string;
  title: string;
  quantity: number;
  status: 'AVAILABLE' | 'REDUCED' | 'SOLD_OUT';
  lineTotalCents: number;
}

export interface RepriseCommandeProps {
  firstName: string;
  lines: RepriseLine[];
  totalTtcCents: number;
  promoCode: string | null;
  promoRejectedMessage: string | null;
  buyer: ResumeBuyerFormState;
}

const STATUS_LABEL: Record<RepriseLine['status'], string> = {
  AVAILABLE: 'Disponible',
  REDUCED: 'Quantité réduite',
  SOLD_OUT: 'Épuisé',
};

const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

export function RepriseCommande({
  firstName,
  lines,
  totalTtcCents,
  promoCode,
  promoRejectedMessage,
  buyer,
}: RepriseCommandeProps) {
  const router = useRouter();
  const available = lines.filter((l) => l.status !== 'SOLD_OUT');
  const canResume = available.length > 0;

  const handleResume = () => {
    if (!canResume) {
      return;
    }
    writeStoredCart({
      items: available.map((l) => ({ productId: l.productId, quantity: l.quantity })),
      promoCode,
    });
    try {
      window.sessionStorage.setItem(CHECKOUT_RESUME_STORAGE_KEY, JSON.stringify(buyer));
    } catch {
      // sessionStorage unavailable: the buyer simply re-enters their details
    }
    router.push('/commande');
  };

  return (
    <main
      className="mx-auto w-full max-w-[640px] px-4 py-12"
      data-checkout-reprise="resumable"
    >
      <h1 className="text-2xl font-semibold">
        {firstName ? `Bonjour ${firstName}, reprenez votre commande` : 'Reprenez votre commande'}
      </h1>
      <p className="mt-2">
        Votre paiement n’a pas abouti. Voici l’état actuel de vos articles ; vous
        devrez accepter de nouveau les CGV et effectuer un nouveau paiement.
      </p>

      <ul className="mt-6 space-y-3" aria-label="Articles de la commande">
        {lines.map((line) => (
          <li
            key={line.productId}
            className="flex items-start justify-between gap-3 border-b pb-3"
            data-reprise-line-status={line.status}
          >
            <span>
              {line.title}
              {line.status !== 'SOLD_OUT' ? ` × ${line.quantity}` : ''}
              <span className="block text-sm font-medium">{STATUS_LABEL[line.status]}</span>
            </span>
            {line.status !== 'SOLD_OUT' ? (
              <span className="tabular-nums">{eur.format(line.lineTotalCents / 100)}</span>
            ) : null}
          </li>
        ))}
      </ul>

      <div aria-live="polite" className="mt-4 space-y-2">
        {lines.some((l) => l.status === 'SOLD_OUT') ? (
          <p>Certains articles ne sont plus disponibles et ont été retirés de votre panier.</p>
        ) : null}
        {lines.some((l) => l.status === 'REDUCED') ? (
          <p>Certaines quantités ont été ajustées au stock disponible.</p>
        ) : null}
        {promoRejectedMessage ? <p>{promoRejectedMessage}</p> : null}
      </div>

      {canResume ? (
        <p className="mt-4 text-lg font-semibold tabular-nums" data-reprise-total="true">
          Total : {eur.format(totalTtcCents / 100)} (hors livraison)
        </p>
      ) : (
        <p className="mt-4">
          Aucun article n’est disponible pour le moment.{' '}
          <Link href="/collections/toutes" className="inline-flex min-h-11 items-center underline">
            Voir les collections
          </Link>
        </p>
      )}

      <button
        type="button"
        onClick={handleResume}
        aria-disabled={!canResume}
        data-reprise-cta="true"
        className={`mt-6 inline-flex min-h-11 min-w-11 items-center justify-center rounded px-6 py-3 font-semibold ${
          canResume
            ? 'bg-[#7E5E16] text-white'
            : 'cursor-not-allowed border border-[#7E5E16] bg-transparent text-[#7E5E16]'
        }`}
      >
        Reprendre ma commande
      </button>
    </main>
  );
}
