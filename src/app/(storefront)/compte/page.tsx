import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { BoutonDeconnexion } from '@/components/account/bouton-deconnexion';
import { HistoriqueCommandes } from '@/components/account/historique-commandes';
import { getSessionUser } from '@/lib/auth';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Mon compte — PARFUM DU CIEL',
  robots: { index: false, follow: false },
};

export default async function ComptePage() {
  const user = await getSessionUser(await headers());
  if (!user) {
    redirect('/connexion');
  }

  // Strictly scoped by the session user id, never by email.
  const orders = await getContainer().checkoutOrders.listOrdersForUser(user.id);

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 py-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Mon compte</h1>
          <p className="mt-1 break-words text-base text-[#52525B]">{user.email}</p>
        </div>
        <BoutonDeconnexion />
      </div>
      <h2 className="mt-8 mb-4 text-xl font-semibold">Mes commandes</h2>
      <HistoriqueCommandes orders={orders} />
    </main>
  );
}
