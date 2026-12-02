import { revalidatePath, revalidateTag } from 'next/cache';
import { CACHE_TAGS } from '@/lib/cache-tags';

function safeRevalidateTag(tag: string): void {
  try {
    revalidateTag(tag, { expire: 0 });
  } catch {
    // No Next.js request store outside server requests (e.g., Vitest unit runs).
  }
}

function safeRevalidatePath(target: string): void {
  try {
    revalidatePath(target);
  } catch {
    // No Next.js request store outside server requests.
  }
}

/**
 * Invalidates storefront & admin catalog caches immediately after an admin mutation (AD-8).
 */
export function invalidateCatalogCache(options?: {
  productSlugs?: readonly string[];
  categorySlugs?: readonly string[];
}): void {
  safeRevalidateTag(CACHE_TAGS.CATALOG_PRODUCTS);
  safeRevalidateTag(CACHE_TAGS.CATALOG_CATEGORIES);

  for (const slug of new Set(options?.productSlugs ?? [])) {
    if (slug) {
      safeRevalidateTag(CACHE_TAGS.catalogProduct(slug));
      safeRevalidatePath(`/produits/${slug}`);
    }
  }

  for (const slug of new Set(options?.categorySlugs ?? [])) {
    if (slug) {
      safeRevalidateTag(CACHE_TAGS.catalogCollection(slug));
      safeRevalidatePath(`/collections/${slug}`);
    }
  }

  safeRevalidatePath('/');
  safeRevalidatePath('/boutique');
  safeRevalidatePath('/collections/toutes');
  safeRevalidatePath('/admin');
  safeRevalidatePath('/admin/produits');
}
