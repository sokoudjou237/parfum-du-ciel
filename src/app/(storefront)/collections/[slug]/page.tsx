import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BarreCategoriesPilules } from '@/components/storefront/barre-categories-pilules';
import { CarteProduit } from '@/components/storefront/carte-produit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getContainer } from '@/lib/container';
import { slugParamSchema, type CatalogSort } from '@/modules/catalog';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface CollectionPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    q?: string | string[];
    tri?: string | string[];
    page?: string | string[];
  }>;
}

function buildCollectionUrl(
  slug: string,
  options: { q?: string | null; tri?: CatalogSort; page?: number },
): string {
  const search = new URLSearchParams();
  if (options.q && options.q.trim().length > 0) {
    search.set('q', options.q.trim());
  }
  if (options.tri && options.tri !== 'nouveautes') {
    search.set('tri', options.tri);
  }
  if (options.page && options.page > 1) {
    search.set('page', String(options.page));
  }
  const qs = search.toString();
  return qs ? `/collections/${slug}?${qs}` : `/collections/${slug}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const slugCheck = slugParamSchema.safeParse(slug);
  if (!slugCheck.success) {
    return {
      title: 'Collection introuvable — PARFUM DU CIEL',
    };
  }

  const normalizedSlug = slugCheck.data.toLowerCase();
  if (normalizedSlug === 'toutes') {
    return {
      title: 'Toutes nos créations 2027 — PARFUM DU CIEL',
      description:
        'Découvrez les agendas 2027, calendriers 2027 et créations papier illustrées à la main par PARFUM DU CIEL.',
    };
  }

  const container = getContainer();
  const categories = await container.catalog.listActiveCategories();
  const activeCategory = categories.find((cat) => cat.slug === normalizedSlug);

  if (!activeCategory) {
    return {
      title: 'Collection introuvable — PARFUM DU CIEL',
    };
  }

  return {
    title: `${activeCategory.name} — PARFUM DU CIEL`,
    description:
      activeCategory.description ??
      'Découvrez les agendas 2027, calendriers 2027 et créations papier illustrées à la main par PARFUM DU CIEL.',
  };
}

export default async function CollectionPage({
  params,
  searchParams,
}: CollectionPageProps) {
  const [{ slug }, queryParams] = await Promise.all([params, searchParams]);
  const container = getContainer();
  const listing = await container.catalog.getCollectionCatalog({
    slug,
    q: queryParams.q,
    tri: queryParams.tri,
    page: queryParams.page,
  });

  if (!listing) {
    notFound();
  }

  const pageTitle = listing.activeCategory
    ? listing.activeCategory.name
    : 'Toutes nos créations';

  return (
    <div className="bg-[#FFFFFF]">
      <div className="mx-auto max-w-[1200px] px-3 py-8 sm:px-8 sm:py-10">
        <div className="space-y-2 border-b border-[#E4E2DD] pb-6">
          <p className="text-xs font-semibold tracking-[0.1em] uppercase text-[#52525B]">
            Catalogue 2027 · PARFUM DU CIEL
          </p>
          <h1 className="font-serif text-[1.5rem] font-semibold leading-tight tracking-[-0.015em] text-[#18181B] sm:text-[1.75rem]">
            {pageTitle}
          </h1>
          {listing.activeCategory?.description ? (
            <p className="max-w-[60ch] text-sm leading-relaxed text-[#52525B]">
              {listing.activeCategory.description}
            </p>
          ) : null}
          <p className="text-xs text-[#52525B] tabular-nums" data-catalogue-count="true">
            {listing.totalItems} création{listing.totalItems > 1 ? 's' : ''}
            {listing.query ? ` pour « ${listing.query} »` : ''}
          </p>
        </div>

        <div className="space-y-5 pt-6">
          <BarreCategoriesPilules
            categories={listing.categories}
            activeSlug={listing.activeCategorySlug}
            query={listing.query}
            sort={listing.sort}
          />

          <form
            key={`${listing.activeCategorySlug}:${listing.query ?? ''}:${listing.sort}`}
            method="get"
            action={`/collections/${listing.activeCategorySlug}`}
            role="search"
            aria-label="Filtrer et trier le catalogue"
            className="flex flex-col gap-3 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-3 sm:flex-row sm:items-end sm:p-4"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <label
                htmlFor="catalog-search-q"
                className="block text-xs font-semibold text-[#18181B]"
              >
                Rechercher une création
              </label>
              <Input
                id="catalog-search-q"
                name="q"
                type="search"
                defaultValue={listing.query ?? ''}
                placeholder="Agenda, calendrier, marque-page…"
              />
            </div>

            <div className="space-y-1 sm:w-52">
              <label
                htmlFor="catalog-sort-tri"
                className="block text-xs font-semibold text-[#18181B]"
              >
                Trier par
              </label>
              <select
                id="catalog-sort-tri"
                name="tri"
                defaultValue={listing.sort}
                className="focus-ring-light min-h-[44px] w-full rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-3 py-2 text-sm text-[#18181B]"
              >
                <option value="nouveautes">Nouveautés</option>
                <option value="prix-asc">Prix croissant</option>
                <option value="prix-desc">Prix décroissant</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="outline" className="rounded-[8px]">
                Appliquer
              </Button>
              {listing.query ? (
                <Link
                  href={buildCollectionUrl(listing.activeCategorySlug, {
                    tri: listing.sort,
                  })}
                  className="focus-ring-light inline-flex min-h-[44px] items-center px-2 text-xs font-semibold text-[#18181B] underline underline-offset-4 hover:text-[#7E5E16]"
                >
                  Effacer
                </Link>
              ) : null}
            </div>
          </form>
        </div>

        {listing.items.length === 0 ? (
          <section
            data-catalogue-empty="true"
            className="mt-8 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] px-5 py-12 text-center"
          >
            <h2 className="font-serif text-xl font-semibold text-[#18181B]">
              {listing.query
                ? `Aucune création trouvée pour « ${listing.query} »`
                : 'Aucune création disponible dans cette collection'}
            </h2>
            <p className="mx-auto mt-2 max-w-[46ch] text-sm leading-relaxed text-[#52525B]">
              Essayez un autre mot-clé ou parcourez l&apos;ensemble de nos créations 2027.
            </p>
            <div className="mt-6">
              <Button asChild className="rounded-full">
                <Link href="/collections/toutes">Voir toute la collection</Link>
              </Button>
            </div>
          </section>
        ) : (
          <section aria-label="Liste des produits" className="mt-8">
            <div
              data-catalogue-grille="true"
              className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4"
            >
              {listing.items.map((product) => (
                <CarteProduit key={product.id} product={product} />
              ))}
            </div>

            {listing.totalPages > 1 ? (
              <nav
                aria-label="Pagination du catalogue"
                data-catalogue-pagination="true"
                className="mt-10 flex flex-wrap items-center justify-center gap-2 border-t border-[#E4E2DD] pt-6"
              >
                {listing.page > 1 ? (
                  <Link
                    href={buildCollectionUrl(listing.activeCategorySlug, {
                      q: listing.query,
                      tri: listing.sort,
                      page: listing.page - 1,
                    })}
                    className="focus-ring-light inline-flex min-h-[44px] items-center rounded-full border border-[#71717A] bg-[#FFFFFF] px-4 text-xs font-semibold text-[#18181B] hover:border-[#18181B] hover:bg-[#FAF9F7]"
                  >
                    Précédent
                  </Link>
                ) : null}

                {Array.from({ length: listing.totalPages }, (_, i) => i + 1).map(
                  (pageNum) => {
                    const isCurrent = pageNum === listing.page;
                    return (
                      <Link
                        key={pageNum}
                        href={buildCollectionUrl(listing.activeCategorySlug, {
                          q: listing.query,
                          tri: listing.sort,
                          page: pageNum,
                        })}
                        aria-current={isCurrent ? 'page' : undefined}
                        aria-label={`Page ${pageNum}`}
                        className={
                          isCurrent
                            ? 'focus-ring-light inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#18181B] bg-[#18181B] px-3 text-xs font-semibold text-[#FFFFFF] tabular-nums'
                            : 'focus-ring-light inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#71717A] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#18181B] tabular-nums hover:border-[#18181B] hover:bg-[#FAF9F7]'
                        }
                      >
                        {pageNum}
                      </Link>
                    );
                  },
                )}

                {listing.page < listing.totalPages ? (
                  <Link
                    href={buildCollectionUrl(listing.activeCategorySlug, {
                      q: listing.query,
                      tri: listing.sort,
                      page: listing.page + 1,
                    })}
                    className="focus-ring-light inline-flex min-h-[44px] items-center rounded-full border border-[#71717A] bg-[#FFFFFF] px-4 text-xs font-semibold text-[#18181B] hover:border-[#18181B] hover:bg-[#FAF9F7]"
                  >
                    Suivant
                  </Link>
                ) : null}
              </nav>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}
