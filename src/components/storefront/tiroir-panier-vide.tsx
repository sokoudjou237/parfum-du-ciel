'use client';

import type { StoreSettings } from '@/modules/settings';
import { TiroirPanier } from './tiroir-panier';

/**
 * Backwards-compatible re-export delegating to the dynamic TiroirPanier component.
 */
export function TiroirPanierVide({ storeSettings }: { storeSettings: StoreSettings }) {
  return <TiroirPanier storeSettings={storeSettings} />;
}
