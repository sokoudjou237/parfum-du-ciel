import {
  applyPromoCodeAction,
  recalculateCartAction,
} from '@/app/(storefront)/cart-actions';
import { BandeauAnnonce } from '@/components/storefront/bandeau-annonce';
import { BarreNavigationMobileBasse } from '@/components/storefront/barre-navigation-mobile-basse';
import { BarreNavigationVitrine } from '@/components/storefront/barre-navigation-vitrine';
import { PiedDePage } from '@/components/storefront/pied-de-page';
import { StorefrontShellProvider } from '@/components/storefront/storefront-shell-provider';
import { TiroirPanier } from '@/components/storefront/tiroir-panier';
import { getContainer } from '@/lib/container';

export async function StorefrontChrome({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const container = getContainer();
  const [storeSettings, announcement] = await Promise.all([
    container.settings.getStoreSettings(),
    container.editorial.getActiveAnnouncement(),
  ]);

  return (
    <StorefrontShellProvider
      recalculateAction={recalculateCartAction}
      applyPromoAction={applyPromoCodeAction}
    >
      <div className="flex min-h-screen flex-col bg-[#FFFFFF] text-[#18181B]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-[#18181B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#FFFFFF] focus:ring-offset-2 focus:ring-offset-[#18181B]"
        >
          Aller au contenu principal
        </a>

        <BandeauAnnonce banner={announcement} />
        <BarreNavigationVitrine storeSettings={storeSettings} />

        <main
          id="main-content"
          data-storefront-main="true"
          className="flex-1 pb-[calc(72px+env(safe-area-inset-bottom))] sm:pb-0"
        >
          {children}
        </main>

        <PiedDePage storeSettings={storeSettings} />
        <BarreNavigationMobileBasse />
        <TiroirPanier storeSettings={storeSettings} />
      </div>
    </StorefrontShellProvider>
  );
}
