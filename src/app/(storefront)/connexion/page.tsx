import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { FormulaireConnexion } from '@/components/account/formulaire-connexion';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Connexion — PARFUM DU CIEL',
  robots: { index: false, follow: false },
};

export default async function ConnexionPage() {
  if (await getSessionUser(await headers())) {
    redirect('/compte');
  }

  return (
    <main className="mx-auto w-full max-w-[480px] px-4 py-12">
      <h1 className="text-2xl font-semibold">Mon compte</h1>
      <p className="mt-2 mb-6 text-base">
        Le compte est facultatif : vous pouvez toujours commander sans vous connecter.
      </p>
      <FormulaireConnexion />
    </main>
  );
}
