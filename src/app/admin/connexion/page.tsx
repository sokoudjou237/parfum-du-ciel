import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FormulaireConnexionAdmin } from '@/components/admin/formulaire-connexion-admin';
import { getSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Connexion administration — PARFUM DU CIEL',
  robots: { index: false, follow: false },
};

export default async function AdminConnexionPage() {
  const user = await getSessionUser(await headers());
  if (user?.role === 'ADMIN') {
    redirect('/admin');
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[460px] flex-col justify-center px-4 py-12">
      <div className="mb-6 space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#7E5E16]">
          PARFUM DU CIEL
        </p>
        <h1 className="font-serif text-3xl font-semibold text-[#18181B]">
          Administration privée
        </h1>
        <p className="text-sm text-[#52525B]">
          Accès réservé à l’administratrice de la boutique. Aucune inscription publique.
        </p>
      </div>

      <FormulaireConnexionAdmin />

      <div className="mt-6">
        <Link
          href="/"
          className="focus-ring-light inline-flex min-h-[44px] items-center text-sm text-[#52525B] underline underline-offset-4 hover:text-[#18181B]"
        >
          Retour au site public
        </Link>
      </div>
    </main>
  );
}
