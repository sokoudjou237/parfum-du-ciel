import Link from 'next/link';
import { getVisibleSections } from '@/lib/site-navigation';
import { isSafeHttpUrl, type StoreSettings } from '@/modules/settings';

const BOUTIQUE_LINKS = [
  { href: '/boutique', label: 'La boutique' },
  { href: '/collections/toutes', label: 'Toutes les créations' },
  { href: '/collections/agendas-2027', label: 'Agendas 2027' },
  { href: '/collections/calendriers-2027', label: 'Calendriers 2027' },
  { href: '/favoris', label: 'Favoris' },
] as const;

const INFO_LINKS = [
  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact & RGPD' },
  { href: '/cgv', label: 'CGV' },
  { href: '/mentions-legales', label: 'Mentions légales' },
  { href: '/suivi', label: 'Suivre ma commande' },
] as const;

export function PiedDePage({ storeSettings }: { storeSettings: StoreSettings }) {
  const safeInstagramUrl = isSafeHttpUrl(storeSettings.instagramUrl)
    ? storeSettings.instagramUrl
    : null;

  const ministrySections = getVisibleSections().filter((section) => section.key !== 'boutique');

  return (
    <footer
      aria-label="Pied de page boutique"
      className="hidden border-t border-[#C5A049]/50 bg-[#18181B] text-[#FFFFFF] sm:block"
    >
      <div className="mx-auto max-w-[1200px] px-8 py-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3 lg:grid-cols-5">
          {/* Identity column */}
          <div className="space-y-3">
            <p className="font-serif text-lg font-semibold tracking-[0.08em] text-[#FFFFFF]">
              {storeSettings.storeName}
            </p>
            <p className="text-sm text-[#E4E2DD]">{storeSettings.brandSubtitle}</p>
            <p className="text-[0.8125rem] leading-relaxed text-[#E4E2DD]">
              {storeSettings.vatMention}
            </p>
            <div className="text-[0.8125rem] text-[#E4E2DD]">
              <a
                href={`mailto:${storeSettings.contactEmail}`}
                className="focus-ring-dark inline-flex min-h-[44px] items-center text-[#E4E2DD] underline underline-offset-4 hover:text-[#FFFFFF]"
              >
                {storeSettings.contactEmail}
              </a>
            </div>
            {safeInstagramUrl ? (
              <div className="text-[0.8125rem]">
                <a
                  href={safeInstagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="focus-ring-dark inline-flex min-h-[44px] items-center text-[#E4E2DD] underline underline-offset-4 hover:text-[#FFFFFF]"
                >
                  Instagram
                </a>
              </div>
            ) : null}
          </div>

          {/* Rubriques du ministère */}
          <div>
            <h2 className="mb-3 font-serif text-base font-semibold tracking-[0.04em] text-[#FFFFFF]">
              Le ministère
            </h2>
            <ul className="space-y-0.5">
              {ministrySections.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    className="focus-ring-dark inline-flex min-h-[44px] items-center text-[0.8125rem] text-[#E4E2DD] underline underline-offset-4 hover:text-[#FFFFFF]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 1: Boutique */}
          <div>
            <h2 className="mb-3 font-serif text-base font-semibold tracking-[0.04em] text-[#FFFFFF]">
              Boutique
            </h2>
            <ul className="space-y-0.5">
              {BOUTIQUE_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="focus-ring-dark inline-flex min-h-[44px] items-center text-[0.8125rem] text-[#E4E2DD] underline underline-offset-4 hover:text-[#FFFFFF]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 2: Informations */}
          <div>
            <h2 className="mb-3 font-serif text-base font-semibold tracking-[0.04em] text-[#FFFFFF]">
              Informations
            </h2>
            <ul className="space-y-0.5">
              {INFO_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="focus-ring-dark inline-flex min-h-[44px] items-center text-[0.8125rem] text-[#E4E2DD] underline underline-offset-4 hover:text-[#FFFFFF]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Livraison */}
          <div>
            <h2 className="mb-3 font-serif text-base font-semibold tracking-[0.04em] text-[#FFFFFF]">
              Livraison
            </h2>
            <ul className="space-y-2.5 text-[0.8125rem] leading-relaxed text-[#E4E2DD]">
              <li>{storeSettings.pickupSummary}</li>
              <li>France métropolitaine (Standard, Express &amp; Point Relais)</li>
              <li>La Réunion &amp; DROM (971–976)</li>
              <li>International (Île Maurice, Madagascar &amp; Monde)</li>
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-[#C5A049]/30 pt-6 text-[0.8125rem] leading-relaxed text-[#E4E2DD]">
          <p>
            Confidentialité &amp; traceurs : seuls des cookies techniques strictement nécessaires au panier, à la session et à la sécurité du paiement sont utilisés (zéro traceur publicitaire). Pour exercer vos droits RGPD ou consulter nos informations médiateur :
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
            <li>
              <Link
                href="/mentions-legales"
                className="focus-ring-dark inline-flex min-h-[44px] items-center text-[#E4E2DD] underline underline-offset-4 hover:text-[#FFFFFF]"
              >
                Mentions légales
              </Link>
            </li>
            <li>
              <Link
                href="/contact?objet=rgpd"
                className="focus-ring-dark inline-flex min-h-[44px] items-center text-[#E4E2DD] underline underline-offset-4 hover:text-[#FFFFFF]"
              >
                Contact RGPD
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
