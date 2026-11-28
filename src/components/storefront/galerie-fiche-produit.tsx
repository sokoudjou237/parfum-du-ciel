'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  SHIPPING_FORMAT_LABELS,
  formatEuroCents,
  formatWeightGrams,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CatalogProductDetail } from '@/modules/catalog';
import type { StoreSettings } from '@/modules/settings';
import { BadgeEtatProduit } from './badge-etat-produit';
import { useStorefrontShell } from './storefront-shell-provider';

export function GalerieFicheProduit({
  product,
  storeSettings,
}: {
  product: CatalogProductDetail;
  storeSettings: StoreSettings;
}) {
  const { addItem } = useStorefrontShell();

  const [activeImageIndex, setActiveImageIndex] = React.useState(0);
  const [failedImageIds, setFailedImageIds] = React.useState<Record<string, boolean>>({});
  const [quantity, setQuantity] = React.useState(1);

  const mainImgRef = React.useRef<HTMLImageElement | null>(null);
  const statusDescId = React.useId();

  const images = product.images;
  const boundedIndex =
    images.length > 0 && activeImageIndex < images.length ? activeImageIndex : 0;
  const currentImage = images[boundedIndex] ?? null;
  const hasVisibleImage =
    currentImage !== null && !failedImageIds[currentImage.id];

  React.useEffect(() => {
    const imgEl = mainImgRef.current;
    if (currentImage && imgEl && imgEl.complete && imgEl.naturalWidth === 0) {
      setFailedImageIds((prev) =>
        prev[currentImage.id] ? prev : { ...prev, [currentImage.id]: true },
      );
    }
  }, [currentImage]);

  const isPurchasable = product.availability.isPurchasable;
  const maxQuantity = Math.max(1, product.availability.availableForSale);
  const safeQuantity = Math.min(Math.max(1, quantity), maxQuantity);

  const hasDiscount =
    product.compareAtPriceCents !== null &&
    product.compareAtPriceCents > product.priceCents;

  const goToPrevious = () => {
    if (images.length <= 1) {
      return;
    }
    setActiveImageIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goToNext = () => {
    if (images.length <= 1) {
      return;
    }
    setActiveImageIndex((prev) => (prev + 1) % images.length);
  };

  const handleGalleryKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (images.length <= 1) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPrevious();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToNext();
    }
  };

  const handleAddToCart = () => {
    if (!isPurchasable) {
      return;
    }
    void addItem({
      productId: product.id,
      quantity: safeQuantity,
      maxAvailable: product.availability.availableForSale,
      title: product.title,
    });
  };

  return (
    <div
      data-galerie-fiche-produit={product.slug}
      className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10"
    >
      {/* Left column: 3:4 photo gallery */}
      <section
        aria-label={`Galerie photos de ${product.title}`}
        aria-roledescription={images.length > 1 ? 'carousel' : undefined}
        tabIndex={images.length > 1 ? 0 : undefined}
        onKeyDown={handleGalleryKeyDown}
        className="focus-ring-light rounded-[12px] lg:col-span-6"
      >
        {images.length > 1 ? (
          <p className="sr-only" aria-live="polite">
            Photo {boundedIndex + 1} sur {images.length}
          </p>
        ) : null}

        <div className="relative aspect-[3/4] overflow-hidden rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7]">
          {hasVisibleImage && currentImage ? (
            <img
              ref={mainImgRef}
              src={currentImage.url}
              alt={currentImage.isDecorative ? '' : currentImage.altText}
              aria-hidden={currentImage.isDecorative ? 'true' : undefined}
              onError={() =>
                setFailedImageIds((prev) => ({
                  ...prev,
                  [currentImage.id]: true,
                }))
              }
              className={cn(
                'h-full w-full object-cover',
                !isPurchasable && 'opacity-70',
              )}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center px-6 text-center text-sm text-[#52525B]">
              Visuel de présentation en cours de préparation
            </div>
          )}

          {images.length > 1 ? (
            <div className="pointer-events-none absolute inset-x-3 top-1/2 flex -translate-y-1/2 items-center justify-between">
              <button
                type="button"
                onClick={goToPrevious}
                aria-label="Photo précédente"
                className="focus-ring-light pointer-events-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#71717A] bg-[#FFFFFF]/95 text-[#18181B] shadow-sm transition-colors duration-200 hover:border-[#18181B] hover:bg-[#FAF9F7]"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={goToNext}
                aria-label="Photo suivante"
                className="focus-ring-light pointer-events-auto inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#71717A] bg-[#FFFFFF]/95 text-[#18181B] shadow-sm transition-colors duration-200 hover:border-[#18181B] hover:bg-[#FAF9F7]"
              >
                <ChevronRight className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        {images.length > 1 ? (
          <div
            role="group"
            aria-label="Vignettes de la galerie"
            className="mt-3 flex flex-wrap items-center gap-2.5"
          >
            {images.map((image, index) => {
              const isSelected = index === boundedIndex;
              const thumbFailed = Boolean(failedImageIds[image.id]);
              return (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => setActiveImageIndex(index)}
                  aria-label={`Afficher la photo ${index + 1} sur ${images.length}`}
                  aria-current={isSelected ? 'true' : undefined}
                  className={cn(
                    'focus-ring-light relative aspect-[3/4] min-h-[44px] min-w-[44px] w-14 overflow-hidden rounded-[8px] border bg-[#FAF9F7] transition-colors duration-200',
                    isSelected
                      ? 'border-[#18181B] ring-2 ring-[#18181B]'
                      : 'border-[#71717A] hover:border-[#18181B]',
                  )}
                >
                  {!thumbFailed ? (
                    <img
                      src={image.url}
                      alt=""
                      aria-hidden="true"
                      onError={() =>
                        setFailedImageIds((prev) => ({
                          ...prev,
                          [image.id]: true,
                        }))
                      }
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-xs text-[#52525B]">{index + 1}</span>
                  )}
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Right column: Product information, availability, quantity, CTA & 2 delivery boxes */}
      <div className="space-y-6 lg:col-span-6">
        <nav aria-label="Fil d’Ariane" className="flex flex-wrap items-center gap-1.5 text-xs text-[#52525B]">
          <Link
            href="/collections/toutes"
            className="focus-ring-light inline-flex min-h-[44px] items-center underline underline-offset-4 hover:text-[#18181B]"
          >
            Collections
          </Link>
          {product.categories[0] ? (
            <>
              <span aria-hidden="true">/</span>
              <Link
                href={`/collections/${product.categories[0].slug}`}
                className="focus-ring-light inline-flex min-h-[44px] items-center underline underline-offset-4 hover:text-[#18181B]"
              >
                {product.categories[0].name}
              </Link>
            </>
          ) : null}
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="font-semibold text-[#18181B]">
            {product.title}
          </span>
        </nav>

        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="font-serif text-[1.5rem] font-semibold leading-[1.18] tracking-[-0.015em] text-[#18181B] sm:text-[1.75rem]">
              {product.title}
            </h1>
          </div>

          {product.subtitle ? (
            <p className="text-sm leading-relaxed text-[#52525B]">{product.subtitle}</p>
          ) : null}

          <div>
            <BadgeEtatProduit availability={product.availability} />
          </div>
        </div>

        <div className="space-y-1 border-y border-[#E4E2DD] py-4">
          {hasDiscount && product.compareAtPriceCents !== null ? (
            <p className="flex flex-wrap items-baseline gap-3 tabular-nums">
              <span className="text-2xl font-semibold text-[#18181B]">
                <span className="sr-only">Prix actuel : </span>
                {formatEuroCents(product.priceCents)}
              </span>
              <s className="text-base text-[#52525B]">
                <span className="sr-only">Prix initial : </span>
                {formatEuroCents(product.compareAtPriceCents)}
              </s>
            </p>
          ) : (
            <p className="text-2xl font-semibold text-[#18181B] tabular-nums">
              {formatEuroCents(product.priceCents)}
            </p>
          )}
          <p className="text-xs text-[#52525B]">
            Prix TTC · {storeSettings.vatMention}
          </p>
        </div>

        <div className="space-y-3">
          <p className="whitespace-pre-line text-[0.9375rem] leading-[1.6] text-[#18181B]">
            {product.description}
          </p>
          <p className="text-xs text-[#52525B] tabular-nums">
            Poids indicatif : {formatWeightGrams(product.weightGrams)} ·{' '}
            {SHIPPING_FORMAT_LABELS[product.shippingFormat]} · Réf. {product.sku}
          </p>
        </div>

        {/* Quantity selector & CTA */}
        <div className="space-y-3 pt-1">
          {isPurchasable ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-sm font-semibold text-[#18181B]">Quantité</span>
                <div
                  role="group"
                  aria-label="Sélecteur de quantité"
                  className="inline-flex items-center rounded-full border border-[#71717A] bg-[#FFFFFF]"
                >
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.max(1, safeQuantity - 1))}
                    aria-label="Diminuer la quantité"
                    aria-disabled={safeQuantity <= 1 ? 'true' : undefined}
                    className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-l-full text-[#18181B] transition-colors duration-200 hover:bg-[#FAF9F7] aria-[disabled=true]:cursor-not-allowed aria-[disabled=true]:text-[#52525B]"
                  >
                    <Minus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                  </button>
                  <span
                    data-quantity-value="true"
                    aria-live="polite"
                    className="min-w-[44px] px-2 text-center text-sm font-semibold text-[#18181B] tabular-nums"
                  >
                    {safeQuantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity(Math.min(maxQuantity, safeQuantity + 1))}
                    aria-label="Augmenter la quantité"
                    aria-disabled={safeQuantity >= maxQuantity ? 'true' : undefined}
                    className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-r-full text-[#18181B] transition-colors duration-200 hover:bg-[#FAF9F7] aria-[disabled=true]:cursor-not-allowed aria-[disabled=true]:text-[#52525B]"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                  </button>
                </div>
                <span className="text-xs text-[#52525B] tabular-nums">
                  {product.availability.availableForSale} disponible
                  {product.availability.availableForSale > 1 ? 's' : ''}
                </span>
              </div>
              <p
                aria-live="polite"
                data-quantity-limit-notice="true"
                className="text-xs text-[#52525B] tabular-nums"
              >
                {safeQuantity >= maxQuantity
                  ? `Quantité maximale disponible atteinte (${maxQuantity}).`
                  : ''}
              </p>
            </div>
          ) : null}

          {isPurchasable ? (
            <Button
              type="button"
              onClick={handleAddToCart}
              className="w-full rounded-full"
            >
              {product.availability.ctaLabel}
            </Button>
          ) : (
            <div className="space-y-2">
              <Button
                type="button"
                aria-disabled="true"
                aria-describedby={statusDescId}
                onClick={(event) => event.preventDefault()}
                className="w-full rounded-full"
              >
                {product.availability.ctaLabel}
              </Button>
              <p
                id={statusDescId}
                className="rounded-[8px] border border-[#E4E2DD] bg-[#F1F0EE] px-3.5 py-2.5 text-xs leading-relaxed text-[#52525B]"
              >
                {product.availability.statusDescription}
              </p>
            </div>
          )}
        </div>

        {/* 2 delivery summary boxes */}
        <section
          aria-label="Informations et délais de livraison"
          data-delivery-summaries="true"
          className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2"
        >
          <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4">
            <h2 className="text-xs font-semibold tracking-[0.06em] uppercase text-[#18181B]">
              France &amp; Retrait Toulouse
            </h2>
            <p className="mt-1.5 text-[0.8125rem] leading-[1.45] text-[#52525B]">
              {storeSettings.pickupSummary}. Expédition suivie en France métropolitaine (Colissimo ou Point Relais, 2 à 4 jours ouvrés).
            </p>
          </div>

          <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4">
            <h2 className="text-xs font-semibold tracking-[0.06em] uppercase text-[#18181B]">
              La Réunion &amp; International
            </h2>
            <p className="mt-1.5 text-[0.8125rem] leading-[1.45] text-[#52525B]">
              Livraison suivie vers DROM 971–976 (La Réunion, Guadeloupe, Martinique…), Île Maurice, Madagascar et Monde (5 à 12 jours ouvrés ; éventuel octroi de mer ou droits de douane à destination).
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
