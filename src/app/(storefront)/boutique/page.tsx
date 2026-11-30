import type { Metadata } from 'next';
import { BoutiqueAccueil } from '@/components/storefront/boutique-accueil';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Boutique — PARFUM DU CIEL',
};

export default function BoutiquePage() {
  return <BoutiqueAccueil />;
}
