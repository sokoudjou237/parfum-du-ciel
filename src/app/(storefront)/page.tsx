import Link from 'next/link';
import { Globe, MapPin, PackageSearch, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getContainer } from '@/lib/container';

export const dynamic = 'force-dynamic';

export default async function StorefrontHomePage() {
  const storeSettings = await getContainer().settings.getStoreSettings();

  return (
    <div className="bg-[#FFFFFF]">
      {/* Repli éditorial DESIGN.md (sans fausses données ni faux catalogue) */}
      <section
        aria-labelledby="hero-editorial-title"
        className="border-b border-[#E4E2DD] bg-[#FAF9F7]"
      >
        <div className="mx-auto flex min-h-[70vh] max-w-[1200px] flex-col items-center justify-center px-4 py-14 text-center sm:min-h-[78vh] sm:px-8">
          <div className="mx-auto max-w-[640px] space-y-5">
            <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#52525B]">
              {storeSettings.storeName} · {storeSettings.brandSubtitle}
            </p>
            <div aria-hidden="true" className="mx-auto h-px w-16 bg-[#C5A049]" />
            <h1
              id="hero-editorial-title"
              className="font-serif text-[1.25rem] font-semibold leading-[1.18] tracking-[-0.015em] text-[#18181B] sm:text-[1.75rem] sm:leading-[1.14]"
            >
              Agendas &amp; calendriers 2027 illustrés à la main
            </h1>
            <p className="mx-auto max-w-[48ch] text-[0.9375rem] leading-[1.55] text-[#52525B]">
              Un écrin éditorial dédié aux créations papier de la maison {storeSettings.storeName}, façonnées en petites séries et pensées pour accompagner votre année 2027.
            </p>
            <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
              <Button asChild className="w-full rounded-full sm:w-auto">
                <Link href="/collections/toutes">Découvrir la collection</Link>
              </Button>
              <Button asChild variant="outline" className="w-full rounded-full sm:w-auto">
                <Link href="/suivi">Suivre ma commande</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Bloc suivi & 3 piliers de réassurance non interactifs */}
      <section aria-label="Suivi et engagements" className="mx-auto max-w-[1200px] px-3 py-10 sm:px-8">
        <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] px-5 py-7 text-center">
          <span
            aria-hidden="true"
            className="mx-auto mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#EBD5DA] bg-[#FBF0F2] text-[#6B3541]"
          >
            <PackageSearch className="h-5 w-5" strokeWidth={1.5} />
          </span>
          <h2 className="font-serif text-[1.125rem] font-semibold leading-[1.25] tracking-[-0.01em] text-[#18181B] sm:text-[1.25rem]">
            Suivre ma commande
          </h2>
          <p className="mx-auto mt-2 max-w-[46ch] text-[0.8125rem] leading-[1.45] text-[#52525B]">
            Retrouvez l&apos;avancement de votre commande ou précommande, vos consignes de retrait et votre facture PDF ({storeSettings.vatMention}).
          </p>
          <div className="mt-4">
            <Button asChild variant="outline" className="rounded-full">
              <Link href="/suivi">Accéder au suivi</Link>
            </Button>
          </div>
        </div>

        <ul
          aria-label="Engagements de la maison"
          className="mt-6 grid grid-cols-1 gap-4 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-6 sm:grid-cols-3"
        >
          <li className="flex flex-col items-center gap-2 text-center">
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#C5A049] bg-[#FBF0F2] text-[#6B3541]"
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.5} />
            </span>
            <p className="text-sm font-semibold text-[#18181B]">
              Créations 2027 Illustrées à la Main
            </p>
            <p className="text-[0.8125rem] text-[#52525B]">
              Éditions limitées réalisées avec soin par la créatrice.
            </p>
          </li>

          <li className="flex flex-col items-center gap-2 text-center">
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#C5A049] bg-[#FBF0F2] text-[#6B3541]"
            >
              <MapPin className="h-4 w-4" strokeWidth={1.5} />
            </span>
            <p className="text-sm font-semibold text-[#18181B]">
              France &amp; Retrait Atelier Toulouse
            </p>
            <p className="text-[0.8125rem] text-[#52525B]">
              {storeSettings.pickupSummary}
            </p>
          </li>

          <li className="flex flex-col items-center gap-2 text-center">
            <span
              aria-hidden="true"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#C5A049] bg-[#FBF0F2] text-[#6B3541]"
            >
              <Globe className="h-4 w-4" strokeWidth={1.5} />
            </span>
            <p className="text-sm font-semibold text-[#18181B]">
              La Réunion &amp; International
            </p>
            <p className="text-[0.8125rem] text-[#52525B]">
              Expéditions vers DROM 971–976, Île Maurice, Madagascar et Monde.
            </p>
          </li>
        </ul>
      </section>
    </div>
  );
}
