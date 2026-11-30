import type { Metadata } from 'next';
import { rechercherSuiviAction } from './actions';
import { SuiviRecherche } from '@/components/tracking/suivi-recherche';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Suivre ma commande — PARFUM DU CIEL',
  robots: { index: false, follow: false },
};

export default function SuiviPage() {
  return (
    <main className="mx-auto w-full max-w-[640px] px-4 py-12">
      <h1 className="text-2xl font-semibold">Suivre ma commande</h1>
      <p className="mt-2 mb-6 text-base">
        Saisissez votre numéro de commande et l’email ou le code postal de livraison.
      </p>
      <SuiviRecherche submitAction={rechercherSuiviAction} />
    </main>
  );
}
