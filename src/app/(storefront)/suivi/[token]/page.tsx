import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import {
  SuiviDetail,
  SuiviNeutre,
  SuiviResume,
} from '@/components/tracking/suivi-detail';
import { SuiviVerification } from '@/components/tracking/suivi-recherche';
import { getContainer } from '@/lib/container';
import { TRACKING_PROOF_COOKIE_NAME } from '@/modules/checkout-orders';
import { verifierSuiviJetonAction } from '../actions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Suivre ma commande — PARFUM DU CIEL',
  robots: { index: false, follow: false },
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-[640px] px-4 py-12">
      <h1 className="mb-6 text-2xl font-semibold">Suivre ma commande</h1>
      <div className="space-y-6">{children}</div>
    </main>
  );
}

export default async function SuiviTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const proofCookie = (await cookies()).get(TRACKING_PROOF_COOKIE_NAME)?.value ?? null;
  const result = await getContainer().checkoutOrders.lookupTrackingByToken(token, {
    proofCookie,
  });

  if (result.kind === 'neutral') {
    return (
      <Shell>
        <SuiviNeutre />
      </Shell>
    );
  }
  if (result.kind === 'error') {
    return (
      <Shell>
        <p role="status" aria-live="polite">
          Service momentanément indisponible. Réessayez dans quelques instants.
        </p>
      </Shell>
    );
  }
  if (result.kind === 'verified') {
    return (
      <Shell>
        <SuiviDetail detail={result.detail} />
      </Shell>
    );
  }
  return (
    <Shell>
      <SuiviResume summary={result.summary} />
      <SuiviVerification token={token} submitAction={verifierSuiviJetonAction} />
    </Shell>
  );
}
