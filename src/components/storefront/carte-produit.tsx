'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { formatEuroCents } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CatalogProductSummary } from '@/modules/catalog';
import { BadgeEtatProduit } from './badge-etat-produit';
import { useStorefrontShell } from './storefront-shell-provider';

export function CarteProduit({ product }: { product: CatalogProductSummary }) {
  const { addItem } = useStorefrontShell();
  const [failedPrimaryUrl, setFailedPrimaryUrl] = React.useState<string | null>(null);
  const [failedHoverUrl, setFailedHoverUrl] = React.useState<string | null>(null);

  const primaryImgRef = React.useRef<HTMLImageElement | null>(null);
  const hoverImgRef = React.useRef<HTMLImageElement | null>(null);
  const statusDescId = React.useId();

  const rawPrimaryUrl = product.primaryImage?.url ?? null;
  const rawHoverUrl = product.hoverImage?.url ?? null;

  React.useEffect(() => {
    const imgEl = primaryImgRef.current;
    if (rawPrimaryUrl && imgEl && imgEl.complete && imgEl.naturalWidth === 0) {
      setFailedPrimaryUrl(rawPrimaryUrl);
    }
  }, [rawPrimaryUrl]);

  React.useEffect(() => {
    const imgEl = hoverImgRef.current;
    if (rawHoverUrl && imgEl && imgEl.complete && imgEl.naturalWidth === 0) {
      setFailedHoverUrl(rawHoverUrl);
    }
  }, [rawHoverUrl]);

  const primaryUrl = rawPrimaryUrl && failedPrimaryUrl !== rawPrimaryUrl ? rawPrimaryUrl : null;
  const hoverUrl = rawHoverUrl && failedHoverUrl !== rawHoverUrl ? rawHoverUrl : null;
  const hasDiscount =
    product.compareAtPriceCents !== null &&
    product.compareAtPriceCents > product.priceCents;

  const isUnavailable = !product.availability.isPurchasable;

  const handleCtaClick = () => {
    if (isUnavailable) {
      return;
    }
    void addItem({
      productId: product.id,
      quantity: 1,
      maxAvailable: product.availability.availableForSale,
      title: product.title,
    });
  };

  return (
    <article
      data-carte-produit={product.slug}
      className="group flex flex-col rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-2 sm:p-2.5"
    >
      <div className="relative aspect-[3/4] overflow-hidden rounded-[8px] bg-[#FAF9F7]">
        <div className="absolute left-2 top-2 z-10 max-w-[calc(100%-1rem)]">
          <BadgeEtatProduit availability={product.availability} />
        </div>

        {primaryUrl ? (
          <>
            <img
              ref={primaryImgRef}
              src={primaryUrl}
              alt=""
              aria-hidden="true"
              onError={() => setFailedPrimaryUrl(rawPrimaryUrl)}
              className={cn(
                'h-full w-full object-cover',
                isUnavailable && 'opacity-70',
              )}
            />
            {hoverUrl ? (
              <img
                ref={hoverImgRef}
                src={hoverUrl}
                alt=""
                aria-hidden="true"
                onError={() => setFailedHoverUrl(rawHoverUrl)}
                className={cn(
                  'pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-200 ease-out motion-safe:md:group-hover:opacity-100',
                  'motion-reduce:opacity-0 motion-reduce:transition-none',
                  isUnavailable && 'motion-safe:md:group-hover:opacity-70',
                )}
              />
            ) : null}
          </>
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center px-3 text-center text-xs text-[#52525B]"
          >
            Visuel en préparation
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-2">
        <h3 className="font-serif text-[0.875rem] font-semibold leading-[1.25] text-[#18181B] sm:text-[0.9375rem]">
          <Link
            href={`/produits/${product.slug}`}
            className="focus-ring-light inline-flex min-h-[44px] w-full items-center rounded-[6px] py-1 underline-offset-4 hover:underline"
          >
            {product.title}
          </Link>
        </h3>

        {hasDiscount && product.compareAtPriceCents !== null ? (
          <p className="mt-0.5 flex flex-wrap items-baseline gap-2 tabular-nums">
            <span className="text-sm font-semibold text-[#18181B]">
              <span className="sr-only">Prix actuel : </span>
              {formatEuroCents(product.priceCents)}
            </span>
            <s className="text-xs text-[#52525B]">
              <span className="sr-only">Prix initial : </span>
              {formatEuroCents(product.compareAtPriceCents)}
            </s>
          </p>
        ) : (
          <p className="mt-0.5 text-sm font-semibold text-[#18181B] tabular-nums">
            {formatEuroCents(product.priceCents)}
          </p>
        )}

        <div className="mt-auto pt-3">
          {isUnavailable ? (
            <>
              <Button
                type="button"
                variant="card"
                aria-disabled="true"
                aria-describedby={statusDescId}
                onClick={(event) => event.preventDefault()}
                className="w-full whitespace-normal px-2.5 text-center text-xs leading-snug sm:px-4 sm:text-sm"
              >
                <span>{product.availability.ctaLabel}</span>
                <span className="sr-only"> — {product.title}</span>
              </Button>
              <p id={statusDescId} className="sr-only">
                {product.availability.statusDescription}
              </p>
            </>
          ) : (
            <Button
              type="button"
              variant="card"
              onClick={handleCtaClick}
              className="w-full whitespace-normal px-2.5 text-center text-xs leading-snug sm:px-4 sm:text-sm"
            >
              <span>{product.availability.ctaLabel}</span>
              <span className="sr-only"> — {product.title}</span>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
