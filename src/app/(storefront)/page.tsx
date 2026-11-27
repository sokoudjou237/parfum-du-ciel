import Link from 'next/link';
import { BandeauSuiviReassurance } from '@/components/storefront/bandeau-suivi-reassurance';
import { BanniereHero } from '@/components/storefront/banniere-hero';
import { BarreCategoriesPilules } from '@/components/storefront/barre-categories-pilules';
import { CarteProduit } from '@/components/storefront/carte-produit';
import { EncartsPromotionnels } from '@/components/storefront/encarts-promotionnels';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function StorefrontHomePage() {
  const container = getContainer();
  const [storeSettings, showcase, homeCatalog] = await Promise.all([
    container.settings.getStoreSettings(),
    container.editorial.getHomeShowcase(),
    container.catalog.getHomeCatalog(8),
  ]);

  return (
    <div className="bg-[#FFFFFF]">
      <BanniereHero slides={showcase.heroSlides} storeSettings={storeSettings} />

      <EncartsPromotionnels cards={showcase.collectionCards} />

      {homeCatalog.categories.length > 0 || homeCatalog.products.length > 0 ? (
        <section
          aria-labelledby="home-products-title"
          data-accueil-produits="true"
          className="mx-auto max-w-[1200px] px-3 pt-10 sm:px-8"
        >
          {homeCatalog.categories.length > 0 ? (
            <div className="mb-6">
              <BarreCategoriesPilules categories={homeCatalog.categories} activeSlug={null} />
            </div>
          ) : null}

          {homeCatalog.products.length > 0 ? (
            <>
              <div className="mb-5 flex flex-wrap items-baseline justify-between gap-4">
                <h2
                  id="home-products-title"
                  className="font-serif text-[1.25rem] font-semibold leading-tight tracking-[-0.01em] text-[#18181B] sm:text-[1.5rem]"
                >
                  Créations 2027
                </h2>
                <Link
                  href="/collections/toutes"
                  className="focus-ring-light inline-flex min-h-[44px] items-center text-sm font-semibold text-[#18181B] underline underline-offset-4 hover:text-[#7E5E16]"
                >
                  Tout découvrir
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
                {homeCatalog.products.map((product) => (
                  <CarteProduit key={product.id} product={product} />
                ))}
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      <BandeauSuiviReassurance storeSettings={storeSettings} />
    </div>
  );
}
