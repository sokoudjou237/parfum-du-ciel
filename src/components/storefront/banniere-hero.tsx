'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isExternalHttpHref } from '@/lib/media-url';
import type { StorefrontBanner } from '@/modules/editorial';
import type { StoreSettings } from '@/modules/settings';
import { MINISTRY_MISSION, MINISTRY_SUBTITLE } from '@/lib/ministry-content';

export type HeroFallbackVariant = 'boutique' | 'ministere';

function HeroCta({
  href,
  label,
  hasImage,
}: {
  href: string;
  label: string;
  hasImage: boolean;
}) {
  const focusClass = hasImage ? 'focus-ring-dark' : 'focus-ring-light';

  if (href.startsWith('/')) {
    return (
      <Button asChild className={`w-full rounded-full sm:w-auto ${focusClass}`}>
        <Link href={href}>{label}</Link>
      </Button>
    );
  }

  const isExternalHttp = isExternalHttpHref(href);
  return (
    <Button asChild className={`w-full rounded-full sm:w-auto ${focusClass}`}>
      <a
        href={href}
        {...(isExternalHttp ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {label}
      </a>
    </Button>
  );
}

function MinistryFallbackHero({ storeSettings }: { storeSettings: StoreSettings }) {
  return (
    <section
      aria-labelledby="hero-editorial-title"
      data-hero-fallback="true"
      data-hero-variant="ministere"
      className="border-b border-[#E4E2DD] bg-gradient-to-b from-[#F8EDEA] to-[#FAF9F7]"
    >
      <div className="mx-auto flex min-h-[70vh] max-w-[1200px] flex-col items-center justify-center px-4 py-14 text-center sm:min-h-[82vh] sm:px-8">
        <div className="mx-auto max-w-[640px] space-y-5">
          <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#52525B]">
            {MINISTRY_SUBTITLE}
          </p>
          <div aria-hidden="true" className="mx-auto h-px w-16 bg-[#C5A049]" />
          <h1
            id="hero-editorial-title"
            className="font-serif text-[1.5rem] font-semibold leading-[1.18] tracking-[-0.015em] text-[#18181B] sm:text-[2.25rem] sm:leading-[1.14]"
          >
            {storeSettings.storeName}
          </h1>
          <p className="mx-auto max-w-[52ch] text-[0.9375rem] leading-[1.55] text-[#52525B] sm:text-base">
            {MINISTRY_MISSION}
          </p>
          <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
            <Button asChild className="w-full rounded-full sm:w-auto">
              <Link href="/a-propos">À propos</Link>
            </Button>
            <Button asChild variant="outline" className="w-full rounded-full sm:w-auto">
              <Link href="/boutique">Visiter la boutique</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function EditorialFallbackHero({ storeSettings }: { storeSettings: StoreSettings }) {
  return (
    <section
      aria-labelledby="hero-editorial-title"
      data-hero-fallback="true"
      className="border-b border-[#E4E2DD] bg-[#FAF9F7]"
    >
      <div className="mx-auto flex min-h-[70vh] max-w-[1200px] flex-col items-center justify-center px-4 py-14 text-center sm:min-h-[82vh] sm:px-8">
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
  );
}

export function BanniereHero({
  slides,
  storeSettings,
  fallback = 'boutique',
}: {
  slides: StorefrontBanner[];
  storeSettings: StoreSettings;
  fallback?: HeroFallbackVariant;
}) {
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [failedImageIds, setFailedImageIds] = React.useState<Record<string, boolean>>({});
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  const safeSlides = slides.slice(0, 3);
  const slideCount = safeSlides.length;
  const boundedIndex = slideCount > 0 && activeIndex < slideCount ? activeIndex : 0;
  const currentSlide = safeSlides[boundedIndex];
  const primaryImage = currentSlide
    ? (currentSlide.desktopImageUrl ?? currentSlide.mobileImageUrl)
    : null;
  const hasVisibleImage =
    Boolean(currentSlide && primaryImage) && !failedImageIds[currentSlide!.id];

  const markImageFailed = React.useCallback((slideId: string) => {
    setFailedImageIds((prev) => (prev[slideId] ? prev : { ...prev, [slideId]: true }));
  }, []);

  React.useEffect(() => {
    if (!currentSlide || !primaryImage) {
      return;
    }
    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth === 0) {
      markImageFailed(currentSlide.id);
    }
  }, [currentSlide, primaryImage, markImageFailed]);

  if (slideCount === 0 || !currentSlide) {
    return fallback === 'ministere' ? (
      <MinistryFallbackHero storeSettings={storeSettings} />
    ) : (
      <EditorialFallbackHero storeSettings={storeSettings} />
    );
  }

  const goPrevious = () => {
    setActiveIndex((prev) => (prev - 1 + slideCount) % slideCount);
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % slideCount);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (slideCount <= 1) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goPrevious();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    }
  };

  const ctaLabel = currentSlide.ctaLabel?.trim() || 'Découvrir';

  return (
    <section
      role="region"
      aria-roledescription={slideCount > 1 ? 'carousel' : undefined}
      aria-label="Vitrine éditoriale PARFUM DU CIEL"
      tabIndex={slideCount > 1 ? 0 : undefined}
      onKeyDown={handleKeyDown}
      data-hero-carousel="true"
      className={`${
        hasVisibleImage ? 'focus-ring-dark bg-[#18181B]' : 'focus-ring-light bg-[#FAF9F7]'
      } relative overflow-hidden border-b border-[#E4E2DD]`}
    >
      {slideCount > 1 ? (
        <p className="sr-only" aria-live="polite">
          Diapositive {boundedIndex + 1} sur {slideCount} : {currentSlide.title}
        </p>
      ) : null}

      {hasVisibleImage && primaryImage ? (
        <div className="absolute inset-0">
          <picture>
            {currentSlide.mobileImageUrl ? (
              <source
                media="(max-width: 639px)"
                srcSet={currentSlide.mobileImageUrl}
              />
            ) : null}
            <img
              ref={imgRef}
              src={primaryImage}
              alt={currentSlide.isDecorative ? '' : currentSlide.altText}
              aria-hidden={currentSlide.isDecorative ? 'true' : undefined}
              onError={() => markImageFailed(currentSlide.id)}
              className="h-full w-full object-cover"
            />
          </picture>
          <div
            aria-hidden="true"
            data-hero-scrim="0.72"
            className="absolute inset-0 bg-gradient-to-t from-[#18181B]/[0.72] to-transparent"
          />
        </div>
      ) : null}

      <div
        role={slideCount > 1 ? 'group' : undefined}
        aria-roledescription={slideCount > 1 ? 'slide' : undefined}
        aria-label={slideCount > 1 ? `${boundedIndex + 1} sur ${slideCount}` : undefined}
        className="relative z-10 mx-auto flex min-h-[70vh] max-w-[1200px] flex-col items-center justify-center px-4 py-14 text-center sm:min-h-[82vh] sm:px-14"
      >
        <div className="mx-auto max-w-[660px] space-y-5">
          <p
            className={`text-xs font-semibold tracking-[0.12em] uppercase ${
              hasVisibleImage ? 'text-[#E4E2DD]' : 'text-[#52525B]'
            }`}
          >
            {storeSettings.storeName} · {storeSettings.brandSubtitle}
          </p>
          <div aria-hidden="true" className="mx-auto h-px w-16 bg-[#C5A049]" />
          <h1
            className={`font-serif text-[1.25rem] font-semibold leading-[1.18] tracking-[-0.015em] sm:text-[1.75rem] sm:leading-[1.14] ${
              hasVisibleImage ? 'text-[#FFFFFF]' : 'text-[#18181B]'
            }`}
          >
            {currentSlide.title}
          </h1>
          {currentSlide.subtitle ? (
            <p
              className={`mx-auto max-w-[50ch] text-[0.9375rem] leading-[1.55] sm:text-base ${
                hasVisibleImage ? 'text-[#FAF9F7]' : 'text-[#52525B]'
              }`}
            >
              {currentSlide.subtitle}
            </p>
          ) : null}
          {currentSlide.ctaHref ? (
            <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
              <HeroCta
                href={currentSlide.ctaHref}
                label={ctaLabel}
                hasImage={hasVisibleImage}
              />
            </div>
          ) : null}
        </div>

        {slideCount > 1 ? (
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2 sm:mt-10">
            <button
              type="button"
              onClick={goPrevious}
              aria-label="Diapositive précédente"
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border transition-colors duration-200 ${
                hasVisibleImage
                  ? 'focus-ring-dark border-[#E4E2DD]/60 bg-[#18181B]/70 text-[#FFFFFF] hover:bg-[#18181B]'
                  : 'focus-ring-light border-[#71717A] bg-[#FFFFFF] text-[#18181B] hover:bg-[#FAF9F7]'
              }`}
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </button>

            <div className="flex items-center gap-1" role="group" aria-label="Sélection de diapositive">
              {safeSlides.map((slide, index) => {
                const isSelected = index === boundedIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setActiveIndex(index)}
                    aria-label={`Diapositive ${index + 1} sur ${slideCount} : ${slide.title}`}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors duration-200 ${
                      hasVisibleImage ? 'focus-ring-dark' : 'focus-ring-light'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2.5 rounded-full transition-all duration-200 ${
                        isSelected
                          ? 'w-6 bg-[#C5A049]'
                          : hasVisibleImage
                            ? 'w-2.5 bg-[#FFFFFF]/60'
                            : 'w-2.5 bg-[#71717A]/50'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={goNext}
              aria-label="Diapositive suivante"
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border transition-colors duration-200 ${
                hasVisibleImage
                  ? 'focus-ring-dark border-[#E4E2DD]/60 bg-[#18181B]/70 text-[#FFFFFF] hover:bg-[#18181B]'
                  : 'focus-ring-light border-[#71717A] bg-[#FFFFFF] text-[#18181B] hover:bg-[#FAF9F7]'
              }`}
            >
              <ChevronRight className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
