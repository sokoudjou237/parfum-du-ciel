import type { CategoryRow, ProductImageRow, ProductRow } from '@/db/schema';
import type {
  AdminCategoryInput,
  AdminProductInput,
  AdminProductUpdateInput,
  CatalogSort,
} from './schema';

export class CatalogConflictError extends Error {
  readonly field: 'slug' | 'sku' | 'r2Key';

  constructor(field: 'slug' | 'sku' | 'r2Key', message: string) {
    super(message);
    this.name = 'CatalogConflictError';
    this.field = field;
  }
}

export interface ProductWithRelationsRecord {
  product: ProductRow;
  images: ProductImageRow[];
  categories: CategoryRow[];
}

export interface AdminProductWithRelationsRecord extends ProductWithRelationsRecord {
  hasOrderOrReservationRefs: boolean;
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

  findAllCategoriesWithProductCounts?(): Promise<
    Array<{ category: CategoryRow; productCount: number }>
  >;
  findAdminProducts?(params: {
    filter?: 'tous' | 'actifs' | 'inactifs';
    searchQuery?: string | null;
  }): Promise<AdminProductWithRelationsRecord[]>;
  findAdminProductById?(id: string): Promise<AdminProductWithRelationsRecord | null>;
  createCategory?(input: AdminCategoryInput): Promise<CategoryRow>;
  updateCategory?(
    id: string,
    input: AdminCategoryInput,
  ): Promise<{ category: CategoryRow; previousSlug: string } | null>;
  deleteCategory?(id: string): Promise<{ slug: string } | null>;
  createProduct?(input: AdminProductInput): Promise<ProductRow>;
  updateProduct?(
    id: string,
    input: AdminProductUpdateInput,
    options?: { adminUserId?: string | null },
  ): Promise<{
    product: ProductRow;
    previousSlug: string;
    removedR2Keys: string[];
  } | null>;
  deleteProduct?(id: string): Promise<{
    mode: 'soft_deleted' | 'hard_deleted';
    slug: string;
    deletedR2Keys: string[];
  } | null>;
}
