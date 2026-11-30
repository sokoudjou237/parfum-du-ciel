'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutGrid, Menu, PackageSearch, ShoppingBag } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isOverlayFreeRoute } from './notification-toast';
import { useStorefrontShell } from './storefront-shell-provider';

export function BarreNavigationMobileBasse() {
  const pathname = usePathname();
  const { openCart, isCartOpen, totalItemCount, openMenu, isMenuOpen } = useStorefrontShell();

  if (isOverlayFreeRoute(pathname)) {
    return null;
  }

  const cartAriaLabel =
    totalItemCount > 1
      ? `Panier, ${totalItemCount} articles`
      : `Panier, ${totalItemCount} article`;

  const isHomeActive = pathname === '/';
  const isUnder = (base: string) => pathname === base || pathname?.startsWith(`${base}/`);
  const isShopActive = isUnder('/boutique') || isUnder('/collections') || isUnder('/produits');
  const isTrackingActive = isUnder('/suivi');

  return (
    <nav
      aria-label="Navigation rapide mobile"
      data-mobile-bottom-bar="true"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E4E2DD] bg-[#FFFFFF] pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(24,24,27,0.06)] sm:hidden"
    >
      <ul className="grid h-14 grid-cols-5">
        <li>
          <Link
            href="/"
            aria-current={isHomeActive ? 'page' : undefined}
            className={cn(
              'focus-ring-light flex h-14 min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 text-xs font-semibold leading-tight',
              isHomeActive
                ? 'border-t-2 border-[#7E5E16] text-[#18181B]'
                : 'border-t-2 border-transparent text-[#52525B]',
            )}
          >
            <Home
              className={cn('h-4 w-4', isHomeActive ? 'text-[#7E5E16]' : 'text-[#52525B]')}
              strokeWidth={1.7}
              aria-hidden="true"
            />
            <span>Accueil</span>
          </Link>
        </li>

        <li>
          <Link
            href="/boutique"
            aria-current={isShopActive ? 'page' : undefined}
            className={cn(
              'focus-ring-light flex h-14 min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 text-xs font-semibold leading-tight',
              isShopActive
                ? 'border-t-2 border-[#7E5E16] text-[#18181B]'
                : 'border-t-2 border-transparent text-[#52525B]',
            )}
          >
            <LayoutGrid
              className={cn('h-4 w-4', isShopActive ? 'text-[#7E5E16]' : 'text-[#52525B]')}
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <span>Boutique</span>
          </Link>
        </li>

        <li>
          <Link
            href="/suivi"
            aria-current={isTrackingActive ? 'page' : undefined}
            className={cn(
              'focus-ring-light flex h-14 min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 text-xs font-semibold leading-tight',
              isTrackingActive
                ? 'border-t-2 border-[#7E5E16] text-[#18181B]'
                : 'border-t-2 border-transparent text-[#52525B]',
            )}
          >
            <PackageSearch
              className={cn('h-4 w-4', isTrackingActive ? 'text-[#7E5E16]' : 'text-[#52525B]')}
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <span>Suivi</span>
          </Link>
        </li>

        <li>
          <button
            type="button"
            onClick={openCart}
            aria-expanded={isCartOpen}
            aria-controls="storefront-cart-drawer"
            aria-label={cartAriaLabel}
            className="focus-ring-light flex h-14 min-h-[44px] w-full min-w-[44px] flex-col items-center justify-center gap-0.5 border-t-2 border-transparent text-xs font-semibold leading-tight text-[#52525B]"
          >
            <span className="relative inline-flex items-center justify-center">
              <ShoppingBag className="h-4 w-4 text-[#52525B]" strokeWidth={1.6} aria-hidden="true" />
              {totalItemCount > 0 ? (
                <span
                  aria-hidden="true"
                  data-cart-badge="mobile"
                  className="absolute -right-3 -top-1.5 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#7E5E16] px-1 text-xs font-bold leading-none text-[#FFFFFF] tabular-nums"
                >
                  {totalItemCount}
                </span>
              ) : null}
            </span>
            <span>Panier</span>
          </button>
        </li>

        <li>
          <button
            type="button"
            onClick={openMenu}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-storefront-menu"
            aria-label="Menu principal"
            className="focus-ring-light flex h-14 min-h-[44px] w-full min-w-[44px] flex-col items-center justify-center gap-0.5 border-t-2 border-transparent text-xs font-semibold leading-tight text-[#52525B]"
          >
            <Menu className="h-4 w-4 text-[#52525B]" strokeWidth={1.6} aria-hidden="true" />
            <span>Menu</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
