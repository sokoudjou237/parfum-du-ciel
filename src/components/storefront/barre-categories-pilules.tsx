'use client';

import * as React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CatalogCategory, CatalogSort } from '@/modules/catalog';

function buildPillHref(
  slug: string,
  query?: string | null,
  sort?: CatalogSort,
): string {
  const params = new URLSearchParams();
  const trimmedQuery = query?.trim();
  if (trimmedQuery) {
    params.set('q', trimmedQuery);
  }
  if (sort && sort !== 'nouveautes') {
    params.set('tri', sort);
  }
  const qs = params.toString();
  return qs ? `/collections/${slug}?${qs}` : `/collections/${slug}`;
}

export function BarreCategoriesPilules({
  categories,
  activeSlug,
  query,
  sort,
  className,
}: {
  categories: readonly CatalogCategory[];
  activeSlug: string | null;
  query?: string | null;
  sort?: CatalogSort;
  className?: string;
}) {
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [hasOverflow, setHasOverflow] = React.useState(false);

  const checkOverflow = React.useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    setHasOverflow(el.scrollWidth > el.clientWidth + 4);
  }, []);

  React.useEffect(() => {
    checkOverflow();
    window.addEventListener('resize', checkOverflow);
    return () => window.removeEventListener('resize', checkOverflow);
  }, [checkOverflow, categories.length]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({
      left: direction * 200,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  const pills = [
    { slug: 'toutes', name: 'Toutes les créations' },
    ...categories.map((cat) => ({ slug: cat.slug, name: cat.name })),
  ];

  return (
    <nav
      aria-label="Catégories de la boutique"
      data-barre-categories-pilules="true"
      className={cn('relative flex items-center gap-2', className)}
    >
      {hasOverflow ? (
        <button
          type="button"
          onClick={() => scrollByDirection(-1)}
          aria-label="Catégories précédentes"
          className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[#71717A] bg-[#FFFFFF] text-[#18181B] transition-colors duration-200 hover:border-[#18181B] hover:bg-[#FAF9F7] md:hidden"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
        </button>
      ) : null}

      <div
        ref={scrollContainerRef}
        className="flex flex-1 items-center gap-2 overflow-x-auto py-1 md:flex-wrap md:overflow-visible"
      >
        {pills.map((pill) => {
          const isActive = activeSlug === pill.slug;
          return (
            <Link
              key={pill.slug}
              href={buildPillHref(pill.slug, query, sort)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'focus-ring-light inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border px-4 py-2 text-xs font-semibold tracking-[0.06em] uppercase whitespace-nowrap transition-colors duration-200 ease-out',
                isActive
                  ? 'border-[#18181B] bg-[#18181B] text-[#FFFFFF]'
                  : 'border-[#71717A] bg-[#FFFFFF] text-[#52525B] hover:border-[#18181B] hover:text-[#18181B]',
              )}
            >
              {pill.name}
            </Link>
          );
        })}
      </div>

      {hasOverflow ? (
        <button
          type="button"
          onClick={() => scrollByDirection(1)}
          aria-label="Catégories suivantes"
          className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[#71717A] bg-[#FFFFFF] text-[#18181B] transition-colors duration-200 hover:border-[#18181B] hover:bg-[#FAF9F7] md:hidden"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
        </button>
      ) : null}
    </nav>
  );
}
