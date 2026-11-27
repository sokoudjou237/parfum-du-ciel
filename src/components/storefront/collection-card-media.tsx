'use client';

import * as React from 'react';
import type { StorefrontBanner } from '@/modules/editorial';

export function CollectionCardMedia({ card }: { card: StorefrontBanner }) {
  const [imageFailed, setImageFailed] = React.useState(false);
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  const primaryImage = card.desktopImageUrl ?? card.mobileImageUrl;
  const hasVisibleImage = Boolean(primaryImage) && !imageFailed;
  const ctaLabel = card.ctaLabel?.trim() || 'Explorer';

  React.useEffect(() => {
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth === 0) {
      setImageFailed(true);
    }
  }, [primaryImage]);

  return (
    <>
      {hasVisibleImage && primaryImage ? (
        <>
          <picture>
            {card.mobileImageUrl ? (
              <source media="(max-width: 639px)" srcSet={card.mobileImageUrl} />
            ) : null}
            <img
              ref={imgRef}
              src={primaryImage}
              alt={card.isDecorative ? '' : card.altText}
              aria-hidden={card.isDecorative ? 'true' : undefined}
              onError={() => setImageFailed(true)}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          </picture>
          <div
            aria-hidden="true"
            data-collection-scrim="0.65"
            className="absolute inset-0 bg-gradient-to-t from-[#18181B]/[0.65] to-transparent"
          />
        </>
      ) : null}

      <div className="relative z-10 flex h-full flex-col justify-end p-4 sm:p-6">
        <div aria-hidden="true" className="mb-3 h-px w-10 bg-[#C5A049]" />
        <h3
          className={`text-xs font-semibold tracking-[0.08em] uppercase sm:text-[0.8125rem] ${
            hasVisibleImage ? 'text-[#FFFFFF]' : 'text-[#18181B]'
          }`}
        >
          {card.title}
        </h3>
        {card.subtitle ? (
          <p
            className={`mt-1.5 text-xs leading-relaxed sm:text-[0.8125rem] ${
              hasVisibleImage ? 'text-[#FAF9F7]' : 'text-[#52525B]'
            }`}
          >
            {card.subtitle}
          </p>
        ) : null}
        {card.ctaHref ? (
          <span
            className={`mt-3 inline-flex items-center text-xs font-semibold underline underline-offset-4 sm:text-[0.8125rem] ${
              hasVisibleImage ? 'text-[#FFFFFF]' : 'text-[#7E5E16]'
            }`}
          >
            {ctaLabel}
          </span>
        ) : null}
      </div>
    </>
  );
}
