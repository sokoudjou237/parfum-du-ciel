import type { Metadata } from 'next';
import { TunnelCheckout } from '@/components/checkout/tunnel-checkout';
import { getContainer } from '@/lib/container';
import { readRuntimeEnv } from '@/lib/runtime-env';
import {
  quoteCheckoutShippingAction,
  recalculateCheckoutCartAction,
} from './actions';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Passer la commande — PARFUM DU CIEL',
  description:
    'Finalisez votre commande en toute sérénité : coordonnées, mode de livraison ou retrait à Toulouse, et récapitulatif.',
  robots: {
    index: false,
    follow: false,
  },
};

const STRIPE_PUBLISHABLE_KEY_ENV = 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY';

export default async function CommandePage() {
  const storeSettings = await getContainer().settings.getStoreSettings();
  // Dynamic key: a literal NEXT_PUBLIC_* access is inlined at build time (empty in the CI image).
  const stripePublishableKey = readRuntimeEnv(STRIPE_PUBLISHABLE_KEY_ENV)?.trim() || null;

  return (
    <TunnelCheckout
      storeSettings={storeSettings}
      recalculateCartAction={recalculateCheckoutCartAction}
      quoteShippingAction={quoteCheckoutShippingAction}
      stripePublishableKey={stripePublishableKey}
    />
  );
}
