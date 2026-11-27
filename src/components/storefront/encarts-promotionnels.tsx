import Link from 'next/link';
import { isExternalHttpHref } from '@/lib/media-url';
import type { StorefrontBanner } from '@/modules/editorial';
import { CollectionCardMedia } from './collection-card-media';

export function EncartsPromotionnels({ cards }: { cards: StorefrontBanner[] }) {
  const visibleCards = cards.slice(0, 4);
  if (visibleCards.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="collections-editorial-title"
      data-encarts-promotionnels="true"
      className="mx-auto max-w-[1200px] px-3 pt-10 sm:px-8"
    >
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2
          id="collections-editorial-title"
          className="font-serif text-[1.25rem] font-semibold leading-tight tracking-[-0.01em] text-[#18181B] sm:text-[1.5rem]"
        >
          Collections
        </h2>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3">
        {visibleCards.map((card) => {
          const baseCardClass =
            'group relative block aspect-[3/4] overflow-hidden rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7]';

          if (!card.ctaHref) {
            return (
              <article key={card.id} className={baseCardClass}>
                <CollectionCardMedia card={card} />
              </article>
            );
          }

          if (card.ctaHref.startsWith('/')) {
            return (
              <Link
                key={card.id}
                href={card.ctaHref}
                className={`${baseCardClass} focus-ring-light`}
              >
                <CollectionCardMedia card={card} />
              </Link>
            );
          }

          const isExternalHttp = isExternalHttpHref(card.ctaHref);

          return (
            <a
              key={card.id}
              href={card.ctaHref}
              {...(isExternalHttp ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className={`${baseCardClass} focus-ring-light`}
            >
              <CollectionCardMedia card={card} />
            </a>
          );
        })}
      </div>
    </section>
  );
}
