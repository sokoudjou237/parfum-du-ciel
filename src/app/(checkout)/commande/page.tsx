import type { Metadata } from 'next';
import { TunnelCheckout } from '@/components/checkout/tunnel-checkout';
import { getContainer } from '@/lib/container';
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

export default async function CommandePage() {
  const storeSettings = await getContainer().settings.getStoreSettings();
  const stripePublishableKey =
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || null;

  return (
    <TunnelCheckout
      storeSettings={storeSettings}
      recalculateCartAction={recalculateCheckoutCartAction}
      quoteShippingAction={quoteCheckoutShippingAction}
      stripePublishableKey={stripePublishableKey}
    />
  );
}
