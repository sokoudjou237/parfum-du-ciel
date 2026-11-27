import type { CategoryRow, ProductImageRow, ProductRow } from '@/db/schema';
import type { CatalogSort } from './schema';

export interface ProductWithRelationsRecord {
  product: ProductRow;
  images: ProductImageRow[];
  categories: CategoryRow[];
}

export interface FindActiveProductsParams {
  categoryId?: string;
  searchQuery?: string;
  sort: CatalogSort;
  limit: number;
  offset: number;
}

export interface CatalogRepository {
  findActiveCategories(): Promise<CategoryRow[]>;
  findActiveCategoryBySlug(slug: string): Promise<CategoryRow | null>;
  findActiveProducts(
    params: FindActiveProductsParams,
  ): Promise<{ items: ProductWithRelationsRecord[]; total: number }>;
  findFeaturedProducts(limit: number): Promise<ProductWithRelationsRecord[]>;
  findActiveProductBySlug(slug: string): Promise<ProductWithRelationsRecord | null>;
}
