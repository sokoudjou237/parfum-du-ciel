import { z } from 'zod';
import type {
  CategoryRow,
  ProductImageRow,
  ProductRow,
  ShippingFormat,
} from '@/db/schema';
import { isValidMediaKey } from '@/lib/media-url';
import type { ProductAvailabilityResult, ProductSaleMode } from '@/modules/inventory';

export const CATALOG_SORTS = ['nouveautes', 'prix-asc', 'prix-desc'] as const;
export const catalogSortSchema = z.enum(CATALOG_SORTS);
export type CatalogSort = z.infer<typeof catalogSortSchema>;

export const DEFAULT_CATALOG_PAGE_SIZE = 12;

export const shippingFormatSchema = z.enum(['STANDARD', 'GRAND_FORMAT']);
export const saleModeSchema = z.enum(['CLASSIC', 'PREORDER']);

function emptyStringToNull(value: unknown): unknown {
  if (typeof value === 'string' && value.trim().length === 0) {
    return null;
  }
  return value;
}

export const categoryRowSchema = z.object({
  id: z.string().min(1),
  slug: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  description: z.preprocess(emptyStringToNull, z.string().trim().max(600).nullable()),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
}) satisfies z.ZodType<CategoryRow>;

export const productImageRowSchema = z
  .object({
    id: z.string().min(1),
    productId: z.string().min(1),
    r2Key: z
      .string()
      .trim()
      .refine((key) => isValidMediaKey(key), {
        message: 'r2Key must be a valid non-SVG media key',
      }),
    altText: z.preprocess(emptyStringToNull, z.string().trim().max(240).nullable()),
    isDecorative: z.boolean(),
    isPrimary: z.boolean(),
    isHoverAlt: z.boolean(),
    sortOrder: z.number().int(),
    createdAt: z.coerce.date(),
  })
  .superRefine((value, ctx) => {
    if (!value.isDecorative && (!value.altText || value.altText.trim().length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['altText'],
        message: 'altText is required for non-decorative product images',
      });
    }
  }) satisfies z.ZodType<ProductImageRow>;

export const productRowSchema = z
  .object({
    id: z.string().min(1),
    slug: z.string().trim().min(1).max(160),
    sku: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(200),
    subtitle: z.preprocess(emptyStringToNull, z.string().trim().max(280).nullable()),
    description: z.string().trim().min(1),
    priceCents: z.number().int().min(0),
    compareAtPriceCents: z.number().int().min(0).nullable(),
    weightGrams: z.number().int().min(1),
    shippingFormat: shippingFormatSchema,
    saleMode: saleModeSchema,
    stockQuantity: z.number().int().min(0),
    preorderQuota: z.number().int().min(0),
    preorderSoldCount: z.number().int().min(0),
    preorderShipWindow: z.preprocess(emptyStringToNull, z.string().trim().max(200).nullable()),
    lowStockThreshold: z.number().int().min(0),
    isFeatured: z.boolean(),
    isActive: z.boolean(),
    sortOrder: z.number().int(),
    deletedAt: z.coerce.date().nullable(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
  })
  .superRefine((value, ctx) => {
    if (value.compareAtPriceCents !== null && value.compareAtPriceCents < value.priceCents) {
      ctx.addIssue({
        code: 'custom',
        path: ['compareAtPriceCents'],
        message: 'compareAtPriceCents must be >= priceCents',
      });
    }
  }) satisfies z.ZodType<ProductRow>;

export const slugParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i);

export function normalizeCatalogQueryInput(raw: {
  slug: string;
  q?: string | string[] | undefined;
  tri?: string | string[] | undefined;
  page?: string | string[] | number | undefined;
  pageSize?: number | undefined;
}): {
  slug: string;
  query: string | null;
  sort: CatalogSort;
  page: number;
  pageSize: number;
} {
  const firstQ = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const trimmedQ = typeof firstQ === 'string' ? firstQ.trim().slice(0, 120) : '';
  const query = trimmedQ.length > 0 ? trimmedQ : null;

  const firstTri = Array.isArray(raw.tri) ? raw.tri[0] : raw.tri;
  const parsedSort = catalogSortSchema.safeParse(
    typeof firstTri === 'string' ? firstTri.trim().toLowerCase() : undefined,
  );
  const sort: CatalogSort = parsedSort.success ? parsedSort.data : 'nouveautes';

  const firstPage = Array.isArray(raw.page) ? raw.page[0] : raw.page;
  let page = 1;
  if (
    typeof firstPage === 'number' &&
    Number.isSafeInteger(firstPage) &&
    firstPage >= 1 &&
    firstPage <= 10000
  ) {
    page = firstPage;
  } else if (typeof firstPage === 'string' && /^\d+$/.test(firstPage.trim())) {
    const parsedNum = Number.parseInt(firstPage.trim(), 10);
    if (Number.isSafeInteger(parsedNum) && parsedNum >= 1 && parsedNum <= 10000) {
      page = parsedNum;
    }
  }

  const pageSize =
    typeof raw.pageSize === 'number' && Number.isInteger(raw.pageSize) && raw.pageSize >= 1
      ? Math.min(raw.pageSize, 48)
      : DEFAULT_CATALOG_PAGE_SIZE;

  return {
    slug: raw.slug.trim().toLowerCase(),
    query,
    sort,
    page,
    pageSize,
  };
}

export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface CatalogProductImage {
  id: string;
  url: string;
  altText: string;
  isDecorative: boolean;
  isPrimary: boolean;
  isHoverAlt: boolean;
  sortOrder: number;
}

export interface CatalogProductSummary {
  id: string;
  slug: string;
  sku: string;
  title: string;
  subtitle: string | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  weightGrams: number;
  shippingFormat: ShippingFormat;
  saleMode: ProductSaleMode;
  primaryImage: CatalogProductImage | null;
  hoverImage: CatalogProductImage | null;
  categories: CatalogCategory[];
  availability: ProductAvailabilityResult;
}

export interface CatalogProductDetail extends CatalogProductSummary {
  description: string;
  images: CatalogProductImage[];
}

export interface CatalogListingResult {
  categories: CatalogCategory[];
  activeCategory: CatalogCategory | null;
  activeCategorySlug: string;
  query: string | null;
  sort: CatalogSort;
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  items: CatalogProductSummary[];
}

export interface HomeCatalogData {
  categories: CatalogCategory[];
  products: CatalogProductSummary[];
}
