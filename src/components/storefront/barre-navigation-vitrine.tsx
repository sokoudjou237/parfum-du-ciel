'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { getVisibleSections } from '@/lib/site-navigation';
import { isSafeHttpUrl, type StoreSettings } from '@/modules/settings';
import { useStorefrontShell } from './storefront-shell-provider';

const MOBILE_MENU_BOUTIQUE_LINKS = [
  { href: '/collections/toutes', label: 'Toutes les créations' },
  { href: '/collections/agendas-2027', label: 'Agendas 2027' },
  { href: '/collections/calendriers-2027', label: 'Calendriers 2027' },
  { href: '/favoris', label: 'Mes favoris' },
  { href: '/compte', label: 'Mon compte' },
  { href: '/suivi', label: 'Suivre ma commande' },
] as const;

const MOBILE_MENU_INFO_LINKS = [
  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact & RGPD' },
  { href: '/cgv', label: 'Conditions générales de vente (CGV)' },
  { href: '/mentions-legales', label: 'Mentions légales & Confidentialité' },
] as const;

export function BarreNavigationVitrine({ storeSettings }: { storeSettings: StoreSettings }) {
  const router = useRouter();
  const sections = getVisibleSections();
  const { openCart, isCartOpen, totalItemCount, isMenuOpen, setIsMenuOpen, openMenu, closeMenu } =
    useStorefrontShell();

  const cartAriaLabel =
    totalItemCount > 1
      ? `Panier, ${totalItemCount} articles`
      : `Panier, ${totalItemCount} article`;

  const [isSearchOpen, setIsSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');

  const searchToggleRef = React.useRef<HTMLButtonElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (isSearchOpen) {
      searchInputRef.current?.focus();
    }
  }, [isSearchOpen]);

  const closeSearchAndRestoreFocus = React.useCallback(() => {
    setIsSearchOpen(false);
    window.requestAnimationFrame(() => {
      searchToggleRef.current?.focus();
    });
  }, []);

  const handleToggleSearch = () => {
    if (isSearchOpen) {
      setIsSearchOpen(false);
    } else {
      setIsSearchOpen(true);
    }
  };

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed.length === 0) {
      searchInputRef.current?.focus();
      return;
    }
    setIsSearchOpen(false);
    router.push(`/collections/toutes?q=${encodeURIComponent(trimmed)}`);
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSearchAndRestoreFocus();
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#E4E2DD] bg-[#FFFFFF]">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-1 px-2 sm:px-6 lg:px-8">
          {/* Mobile menu button (< 640 px) */}
          <div className="flex items-center sm:hidden">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Ouvrir le menu"
              aria-expanded={isMenuOpen}
              aria-controls="mobile-storefront-menu"
              onClick={openMenu}
            >
              <Menu className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </Button>
          </div>

          {/* Brand lockup + desktop nav */}
          <div className="flex min-w-0 items-center gap-4 lg:gap-7">
            <Link
              href="/"
              aria-label={`${storeSettings.storeName} — ${storeSettings.brandSubtitle}, accueil`}
              className="focus-ring-light inline-flex min-h-[44px] items-center gap-2 rounded-[8px] px-1"
            >
              <Image
                src="/images/logo.jpeg"
                alt="Médaillon PARFUM DU CIEL"
                width={34}
                height={34}
                priority
                className="h-7 w-7 shrink-0 rounded-full border border-[#E4E2DD] object-cover sm:h-9 sm:w-9"
              />
              <span className="font-serif text-[13px] font-semibold tracking-[0.06em] whitespace-nowrap text-[#18181B] min-[360px]:text-sm sm:text-base sm:tracking-[0.08em]">
                {storeSettings.storeName}
              </span>
            </Link>

            <nav aria-label="Navigation principale" className="hidden sm:flex sm:items-center sm:gap-2 md:gap-4 lg:gap-6">
              {sections.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[6px] px-1.5 text-xs font-semibold whitespace-nowrap text-[#52525B] transition-colors duration-200 hover:text-[#18181B] md:text-sm"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Right utility icons */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <Button
              ref={searchToggleRef}
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Rechercher dans la boutique"
              aria-expanded={isSearchOpen}
              aria-controls="storefront-search-panel"
              onClick={handleToggleSearch}
            >
              <Search className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </Button>

            <Link
              href="/suivi"
              className="focus-ring-light hidden min-h-[44px] items-center rounded-[6px] px-1.5 text-sm font-semibold whitespace-nowrap text-[#52525B] transition-colors duration-200 hover:text-[#18181B] lg:inline-flex"
            >
              Suivi commande
            </Link>

            <Link
              href="/favoris"
              aria-label="Mes favoris"
              className="focus-ring-light hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#18181B] transition-colors duration-200 hover:bg-[#FAF9F7] sm:inline-flex"
            >
              <Heart className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </Link>

            <Link
              href="/compte"
              aria-label="Mon compte client"
              className="focus-ring-light hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#18181B] transition-colors duration-200 hover:bg-[#FAF9F7] sm:inline-flex"
            >
              <User className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </Link>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={cartAriaLabel}
              aria-expanded={isCartOpen}
              aria-controls="storefront-cart-drawer"
              onClick={openCart}
              className="relative"
            >
              <ShoppingBag className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
              {totalItemCount > 0 ? (
                <span
                  aria-hidden="true"
                  data-cart-badge="header"
                  className="absolute right-0.5 top-0.5 inline-flex min-h-[20px] min-w-[20px] items-center justify-center rounded-full bg-[#7E5E16] px-1 text-xs font-bold leading-none text-[#FFFFFF] tabular-nums"
                >
                  {totalItemCount}
                </span>
              ) : null}
            </Button>
          </div>
        </div>

        {/* Dedicated expandable search bar (works cleanly down to 320 px) */}
        {isSearchOpen ? (
          <div
            id="storefront-search-panel"
            className="border-t border-[#E4E2DD] bg-[#FAF9F7] px-3 py-2.5 sm:px-6 lg:px-8"
          >
            <form
              role="search"
              aria-label="Rechercher une création"
              onSubmit={handleSearchSubmit}
              onKeyDown={handleSearchKeyDown}
              className="mx-auto flex max-w-[1200px] items-center gap-2"
            >
              <label htmlFor="storefront-search-input" className="sr-only">
                Rechercher dans la boutique
              </label>
              <Input
                ref={searchInputRef}
                id="storefront-search-input"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Rechercher un agenda, calendrier 2027…"
                className="min-w-0 flex-1"
              />
              <Button
                type="submit"
                variant="card"
                size="sm"
                className="shrink-0"
              >
                Rechercher
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Fermer la recherche"
                onClick={closeSearchAndRestoreFocus}
                className="shrink-0 rounded-[8px]"
              >
                <X className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
              </Button>
            </form>
          </div>
        ) : null}
      </header>

      {/* Mobile full menu Sheet mirroring desktop nav & legal footer links */}
      <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
        <SheetContent
          id="mobile-storefront-menu"
          side="left"
          closeLabel="Fermer le menu"
        >
          <SheetHeader>
            <div className="flex items-center gap-2.5">
              <Image
                src="/images/logo.jpeg"
                alt=""
                width={32}
                height={32}
                className="h-8 w-8 rounded-full border border-[#E4E2DD] object-cover"
              />
              <div>
                <SheetTitle className="text-base tracking-[0.06em]">
                  {storeSettings.storeName}
                </SheetTitle>
                <SheetDescription className="text-xs">
                  {storeSettings.brandSubtitle}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
            <nav aria-label="Rubriques du site">
              <p className="mb-2 text-xs font-semibold tracking-[0.08em] uppercase text-[#52525B]">
                Rubriques
              </p>
              <ul className="space-y-1">
                {sections.map((section) => (
                  <li key={section.key}>
                    <Link
                      href={section.href}
                      onClick={closeMenu}
                      className="focus-ring-light flex min-h-[44px] items-center rounded-[8px] px-2 text-sm font-semibold text-[#18181B] hover:bg-[#FAF9F7]"
                    >
                      {section.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-label="Menu boutique">
              <p className="mb-2 text-xs font-semibold tracking-[0.08em] uppercase text-[#52525B]">
                Boutique
              </p>
              <ul className="space-y-1">
                {MOBILE_MENU_BOUTIQUE_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      onClick={closeMenu}
                      className="focus-ring-light flex min-h-[44px] items-center rounded-[8px] px-2 text-sm font-semibold text-[#18181B] hover:bg-[#FAF9F7]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <nav aria-label="Informations et mentions légales">
              <p className="mb-2 text-xs font-semibold tracking-[0.08em] uppercase text-[#52525B]">
                Informations &amp; Légal
              </p>
              <ul className="space-y-1">
                {MOBILE_MENU_INFO_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      onClick={closeMenu}
                      className="focus-ring-light flex min-h-[44px] items-center rounded-[8px] px-2 text-sm text-[#18181B] underline underline-offset-4 hover:bg-[#FAF9F7]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="space-y-2 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 text-xs leading-relaxed text-[#52525B]">
              <p className="font-semibold text-[#18181B]">{storeSettings.pickupSummary}</p>
              <p>{storeSettings.vatMention}</p>
              <div>
                <p>Support :</p>
                <a
                  href={`mailto:${storeSettings.contactEmail}`}
                  className="focus-ring-light inline-flex min-h-[44px] items-center font-semibold text-[#18181B] underline underline-offset-4"
                >
                  {storeSettings.contactEmail}
                </a>
              </div>
              {isSafeHttpUrl(storeSettings.instagramUrl) ? (
                <div>
                  <a
                    href={storeSettings.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="focus-ring-light inline-flex min-h-[44px] items-center font-semibold text-[#18181B] underline underline-offset-4"
                  >
                    Instagram PARFUM DU CIEL
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
