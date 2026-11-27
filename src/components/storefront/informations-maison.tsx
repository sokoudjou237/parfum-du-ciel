import { isSafeHttpUrl, type StoreSettings } from '@/modules/settings';

export function InformationsMaison({
  storeSettings,
  heading = 'Coordonnées & informations légales',
}: {
  storeSettings: StoreSettings;
  heading?: string;
}) {
  const safeInstagramUrl = isSafeHttpUrl(storeSettings.instagramUrl)
    ? storeSettings.instagramUrl
    : null;

  return (
    <aside
      aria-label={heading}
      data-store-info-card="true"
      className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-5 text-sm text-[#18181B]"
    >
      <div aria-hidden="true" className="mb-3 h-px w-10 bg-[#C5A049]" />
      <h2 className="font-serif text-lg font-semibold text-[#18181B]">{heading}</h2>
      <dl className="mt-3 space-y-2 text-[0.875rem] leading-relaxed text-[#52525B]">
        <div>
          <dt className="font-semibold text-[#18181B]">Maison</dt>
          <dd>
            {storeSettings.storeName} — {storeSettings.brandSubtitle}
          </dd>
        </div>

        {storeSettings.siret ? (
          <div>
            <dt className="font-semibold text-[#18181B]">SIRET</dt>
            <dd className="tabular-nums">{storeSettings.siret}</dd>
          </div>
        ) : null}

        <div>
          <dt className="font-semibold text-[#18181B]">E-mail</dt>
          <dd>
            <a
              href={`mailto:${storeSettings.contactEmail}`}
              className="focus-ring-light inline-flex min-h-[44px] items-center font-semibold text-[#7E5E16] underline underline-offset-4 hover:text-[#18181B]"
            >
              {storeSettings.contactEmail}
            </a>
          </dd>
        </div>

        <div>
          <dt className="font-semibold text-[#18181B]">Régime de TVA</dt>
          <dd>{storeSettings.vatMention}</dd>
        </div>

        <div>
          <dt className="font-semibold text-[#18181B]">Retrait à l&apos;atelier</dt>
          <dd>{storeSettings.pickupSummary}</dd>
        </div>

        {safeInstagramUrl ? (
          <div>
            <dt className="font-semibold text-[#18181B]">Instagram</dt>
            <dd>
              <a
                href={safeInstagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-ring-light inline-flex min-h-[44px] items-center font-semibold text-[#7E5E16] underline underline-offset-4 hover:text-[#18181B]"
              >
                Suivre {storeSettings.storeName} sur Instagram
              </a>
            </dd>
          </div>
        ) : null}
      </dl>
    </aside>
  );
}
