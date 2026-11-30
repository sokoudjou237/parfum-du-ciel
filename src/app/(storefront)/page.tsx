import { BoutiqueAccueil } from '@/components/storefront/boutique-accueil';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Temporaire : même contenu que /boutique jusqu'à la Story 6.2 (accueil du ministère).
export default function StorefrontHomePage() {
  return <BoutiqueAccueil />;
}
