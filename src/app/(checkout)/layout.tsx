import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function CheckoutLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const storeSettings = await getContainer().settings.getStoreSettings();

  return (
    <div
      data-checkout-shell="true"
      className="flex min-h-screen flex-col bg-[#FFFFFF] text-[#18181B]"
    >
      <a
        href="#checkout-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-full focus:bg-[#18181B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#FFFFFF] focus:outline-none focus:ring-2 focus:ring-[#FFFFFF] focus:ring-offset-2 focus:ring-offset-[#18181B]"
      >
        Aller au contenu principal
      </a>

      <header className="sticky top-0 z-40 border-b border-[#E4E2DD] bg-[#FFFFFF]/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-16 max-w-[960px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <Link
            href="/collections/toutes"
            className="focus-ring-light inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] px-2 text-xs font-semibold text-[#52525B] transition-colors duration-200 hover:text-[#18181B]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.6} aria-hidden="true" />
            <span>Boutique</span>
          </Link>

          <Link
            href="/"
            className="focus-ring-light flex min-h-[44px] flex-col items-center justify-center rounded-[8px] px-2 text-center"
          >
            <span className="font-serif text-lg font-semibold tracking-[0.06em] text-[#18181B] sm:text-xl">
              {storeSettings.storeName}
            </span>
            <span className="text-xs tracking-[0.14em] text-[#52525B] uppercase">
              {storeSettings.brandSubtitle}
            </span>
          </Link>

          <span className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-medium text-[#52525B]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#7E5E16]" strokeWidth={1.6} aria-hidden="true" />
            <span className="hidden sm:inline">Commande sécurisée</span>
          </span>
        </div>
      </header>

      <main
        id="checkout-main-content"
        data-checkout-main="true"
        className="mx-auto w-full max-w-[960px] flex-1 px-4 py-6 sm:px-6 sm:py-8"
      >
        {children}
      </main>

      <footer className="border-t border-[#E4E2DD] bg-[#FAF9F7]">
        <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-[#52525B] sm:px-6">
          <span>
            {storeSettings.storeName} · {storeSettings.vatMention}
          </span>
          <nav aria-label="Liens légaux de commande" className="flex flex-wrap items-center gap-4">
            <Link
              href="/cgv"
              className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[4px] underline underline-offset-4 hover:text-[#18181B]"
            >
              CGV
            </Link>
            <Link
              href="/mentions-legales"
              className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[4px] underline underline-offset-4 hover:text-[#18181B]"
            >
              Mentions légales
            </Link>
            <Link
              href="/contact"
              className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[4px] underline underline-offset-4 hover:text-[#18181B]"
            >
              Contact
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
