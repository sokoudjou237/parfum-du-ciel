import type { Metadata } from 'next';
import { FormulaireReinitialisation } from '@/components/account/formulaire-reinitialisation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Nouveau mot de passe — PARFUM DU CIEL',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function ReinitialiserPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const value = typeof token === 'string' && token.length > 0 && token.length <= 256 ? token : null;

  return (
    <main className="mx-auto w-full max-w-[480px] px-4 py-12">
      <h1 className="text-2xl font-semibold">Nouveau mot de passe</h1>
      <div className="mt-6">
        <FormulaireReinitialisation token={value} />
      </div>
    </main>
  );
}
