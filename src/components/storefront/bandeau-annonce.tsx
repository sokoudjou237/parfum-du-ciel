import Link from 'next/link';
import { isExternalHttpHref } from '@/lib/media-url';
import type { StorefrontBanner } from '@/modules/editorial';

function renderAnnouncementAction(banner: StorefrontBanner) {
  if (!banner.ctaHref) {
    return null;
  }

  const label = banner.ctaLabel?.trim() || 'Découvrir';
  const className =
    'focus-ring-light inline-flex min-h-[44px] items-center font-semibold text-[#6B3541] underline underline-offset-4 hover:text-[#18181B]';

  if (banner.ctaHref.startsWith('/')) {
    return (
      <Link href={banner.ctaHref} className={className}>
        {label}
      </Link>
    );
  }

  const isExternalHttp = isExternalHttpHref(banner.ctaHref);

  return (
    <a
      href={banner.ctaHref}
      {...(isExternalHttp ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={className}
    >
      {label}
    </a>
  );
}

export function BandeauAnnonce({ banner }: { banner: StorefrontBanner | null }) {
  if (!banner) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Annonce boutique"
      data-bandeau-annonce="true"
      className="border-b border-[#EBD5DA] bg-[#FBF0F2] text-[#6B3541]"
    >
      <div className="mx-auto flex min-h-[44px] max-w-[1200px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 py-1 text-center text-xs font-semibold sm:px-8 sm:text-[0.8125rem]">
        <span>{banner.title}</span>
        {banner.subtitle ? (
          <span className="font-normal text-[#6B3541]">{banner.subtitle}</span>
        ) : null}
        {renderAnnouncementAction(banner)}
      </div>
    </div>
  );
}
