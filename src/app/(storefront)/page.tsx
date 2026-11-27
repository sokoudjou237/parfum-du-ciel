import { BandeauSuiviReassurance } from '@/components/storefront/bandeau-suivi-reassurance';
import { BanniereHero } from '@/components/storefront/banniere-hero';
import { EncartsPromotionnels } from '@/components/storefront/encarts-promotionnels';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function StorefrontHomePage() {
  const container = getContainer();
  const [storeSettings, showcase] = await Promise.all([
    container.settings.getStoreSettings(),
    container.editorial.getHomeShowcase(),
  ]);

  return (
    <div className="bg-[#FFFFFF]">
      <BanniereHero slides={showcase.heroSlides} storeSettings={storeSettings} />
      <EncartsPromotionnels cards={showcase.collectionCards} />
      <BandeauSuiviReassurance storeSettings={storeSettings} />
    </div>
  );
}
