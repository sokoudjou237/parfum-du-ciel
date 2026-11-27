import Link from 'next/link';
import { StorefrontChrome } from '@/components/storefront/storefront-chrome';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <StorefrontChrome>
      <div className="flex min-h-[65vh] flex-col items-center justify-center bg-[#FFFFFF] px-4 py-14 text-[#18181B]">
        <div className="w-full max-w-[560px] rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] px-6 py-10 text-center sm:px-10">
          <p className="text-xs font-semibold tracking-[0.1em] uppercase text-[#52525B]">
            PARFUM DU CIEL · Ministère des Femmes
          </p>
          <h1 className="mt-3 font-serif text-[1.5rem] font-semibold leading-tight tracking-[-0.015em] text-[#18181B] sm:text-[1.75rem]">
            Cette page ou collection n&apos;est pas encore disponible
          </h1>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-[#52525B]">
            Vous pouvez revenir à l&apos;accueil de la boutique ou découvrir la collection dès son ouverture.
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild className="w-full rounded-full sm:w-auto">
              <Link href="/">Retour à l&apos;accueil</Link>
            </Button>
            <Button asChild variant="outline" className="w-full rounded-full sm:w-auto">
              <Link href="/collections/toutes">Voir la collection</Link>
            </Button>
          </div>
        </div>
      </div>
    </StorefrontChrome>
  );
}
