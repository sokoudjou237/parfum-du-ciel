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

export const ADMIN_PRODUCT_FILTERS = [
  'tous',
  'actifs',
  'inactifs',
  'seuil-bas',
  'reservations',
] as const;
export const adminProductFilterSchema = z.enum(ADMIN_PRODUCT_FILTERS);
export type AdminProductFilter = z.infer<typeof adminProductFilterSchema>;

export const ADMIN_PRODUCT_SORTS = [
  'ordre',
  'titre-asc',
  'titre-desc',
  'prix-asc',
  'prix-desc',
  'stock-asc',
  'stock-desc',
] as const;
export const adminProductSortSchema = z.enum(ADMIN_PRODUCT_SORTS);
export type AdminProductSort = z.infer<typeof adminProductSortSchema>;

export const DEFAULT_ADMIN_CATALOG_PAGE_SIZE = 10;

export const adminCategoryInputSchema = z.object({
  name: z.string().trim().min(1, 'Le nom de la catégorie est requis.').max(160),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Le slug est requis.')
    .max(120)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Le slug doit contenir uniquement des lettres minuscules, chiffres et tirets.',
    ),
  description: z.preprocess(emptyStringToNull, z.string().trim().max(600).nullable()),
  sortOrder: z.number().int().min(-10000).max(100000).default(0),
  isActive: z.boolean().default(true),
});

export type AdminCategoryInput = z.infer<typeof adminCategoryInputSchema>;

export const adminProductImageInputSchema = z
  .object({
    r2Key: z
      .string()
      .trim()
      .min(1, 'La clé média est requise.')
      .refine((key) => isValidMediaKey(key), {
        message: 'La clé média doit être une clé R2 valide (JPEG, PNG, WebP ou AVIF, sans SVG ni URL externe).',
      }),
    altText: z.preprocess(emptyStringToNull, z.string().trim().max(240).nullable()),
    isDecorative: z.boolean().default(false),
    isPrimary: z.boolean().default(false),
    isHoverAlt: z.boolean().default(false),
    sortOrder: z.number().int().min(0).max(1000).default(0),
  })
  .superRefine((value, ctx) => {
    if (!value.isDecorative && (!value.altText || value.altText.trim().length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['altText'],
        message: 'Le texte alternatif (alt) est obligatoire pour une image non décorative.',
      });
    }
  });

export type AdminProductImageInput = z.infer<typeof adminProductImageInputSchema>;

const adminProductBaseFields = {
  title: z.string().trim().min(1, 'Le titre est requis.').max(200),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Le slug est requis.')
    .max(160)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Le slug doit contenir uniquement des lettres minuscules, chiffres et tirets.',
    ),
  sku: z
    .string()
    .trim()
    .min(1, 'Le code SKU est requis.')
    .max(80)
    .regex(
      /^[A-Za-z0-9._-]+$/,
      'Le SKU ne peut contenir que lettres, chiffres, points, tirets et underscores.',
    ),
  subtitle: z.preprocess(emptyStringToNull, z.string().trim().max(280).nullable()),
  description: z.string().trim().min(1, 'La description est requise.').max(8000),
  priceCents: z.number().int().min(0, 'Le prix TTC ne peut pas être négatif.').max(100_000_00),
  compareAtPriceCents: z.preprocess(
    (value) => (value === '' || value === undefined ? null : value),
    z.number().int().min(0).max(100_000_00).nullable(),
  ),
  weightGrams: z
    .number()
    .int()
    .min(1, 'Le poids doit être supérieur ou égal à 1 g.')
    .max(100_000),
  shippingFormat: shippingFormatSchema.default('STANDARD'),
  lowStockThreshold: z
    .number()
    .int()
    .min(0, 'Le seuil bas ne peut pas être négatif.')
    .max(100_000),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(-10000).max(100000).default(0),
  categoryIds: z.array(z.string().uuid('Identifiant de catégorie invalide.')).max(20).default([]),
  images: z.array(adminProductImageInputSchema).max(12, 'Maximum 12 visuels par produit.').default([]),
  confirmZeroAvailable: z.boolean().optional(),
};

function applyAdminProductRefinements(
  value: {
    saleMode?: ProductSaleMode;
    preorderShipWindow?: string | null;
    compareAtPriceCents: number | null;
    priceCents: number;
    images: readonly AdminProductImageInput[];
  },
  ctx: z.RefinementCtx,
): void {
  if (
    value.saleMode === 'PREORDER' &&
    (!value.preorderShipWindow || value.preorderShipWindow.trim().length === 0)
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['preorderShipWindow'],
      message: 'La fenêtre d’expédition est obligatoire en mode précommande.',
    });
  }
  if (value.compareAtPriceCents !== null && value.compareAtPriceCents < value.priceCents) {
    ctx.addIssue({
      code: 'custom',
      path: ['compareAtPriceCents'],
      message: 'Le prix barré doit être supérieur ou égal au prix TTC.',
    });
  }
  const seenKeys = new Set<string>();
  value.images.forEach((img, index) => {
    if (seenKeys.has(img.r2Key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['images', index, 'r2Key'],
        message: 'Chaque image doit utiliser une clé média distincte.',
      });
    }
    seenKeys.add(img.r2Key);
  });
}

export const adminProductInputSchema = z
  .object({
    ...adminProductBaseFields,
    saleMode: saleModeSchema.default('CLASSIC'),
    stockQuantity: z.number().int().min(0, 'Le stock ne peut pas être négatif.').max(1_000_000),
    preorderQuota: z
      .number()
      .int()
      .min(0, 'Le quota précommande ne peut pas être négatif.')
      .max(1_000_000),
    preorderShipWindow: z.preprocess(emptyStringToNull, z.string().trim().max(200).nullable()),
  })
  .superRefine(applyAdminProductRefinements);

export type AdminProductInput = z.infer<typeof adminProductInputSchema>;

export const adminProductUpdateInputSchema = z
  .object({
    ...adminProductBaseFields,
    saleMode: saleModeSchema.optional(),
    stockQuantity: z
      .number()
      .int()
      .min(0, 'Le stock ne peut pas être négatif.')
      .max(1_000_000)
      .optional(),
    preorderQuota: z
      .number()
      .int()
      .min(0, 'Le quota précommande ne peut pas être négatif.')
      .max(1_000_000)
      .optional(),
    preorderShipWindow: z
      .preprocess(emptyStringToNull, z.string().trim().max(200).nullable())
      .optional(),
  })
  .superRefine(applyAdminProductRefinements);

export type AdminProductUpdateInput = z.infer<typeof adminProductUpdateInputSchema>;

/**
 * Parses a decimal euro string (e.g. `"28,50"` or `"28.5"`) into exact integer cents.
 */
export function parseEuroInputToCents(raw: string): number | null {
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) {
    return null;
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) {
    return null;
  }
  const euros = Number.parseInt(match[1] ?? '0', 10);
  const centsPart = (match[2] ?? '').padEnd(2, '0');
  const cents = Number.parseInt(centsPart, 10);
  const total = euros * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

export function normalizeAdminCatalogQueryInput(raw: {
  filtre?: string | string[] | undefined;
  tri?: string | string[] | undefined;
  q?: string | string[] | undefined;
  page?: string | string[] | number | undefined;
  pageSize?: number | undefined;
}): {
  filter: AdminProductFilter;
  sort: AdminProductSort;
  query: string | null;
  page: number;
  pageSize: number;
} {
  const firstFiltre = Array.isArray(raw.filtre) ? raw.filtre[0] : raw.filtre;
  const parsedFilter = adminProductFilterSchema.safeParse(
    typeof firstFiltre === 'string' ? firstFiltre.trim().toLowerCase() : undefined,
  );
  const filter: AdminProductFilter = parsedFilter.success ? parsedFilter.data : 'tous';

  const firstTri = Array.isArray(raw.tri) ? raw.tri[0] : raw.tri;
  const parsedSort = adminProductSortSchema.safeParse(
    typeof firstTri === 'string' ? firstTri.trim().toLowerCase() : undefined,
  );
  const sort: AdminProductSort = parsedSort.success ? parsedSort.data : 'ordre';

  const firstQ = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const trimmedQ = typeof firstQ === 'string' ? firstQ.trim().slice(0, 120) : '';
  const query = trimmedQ.length > 0 ? trimmedQ : null;

  const firstPage = Array.isArray(raw.page) ? raw.page[0] : raw.page;
  let page = 1;
  if (typeof firstPage === 'number' && Number.isSafeInteger(firstPage) && firstPage >= 1) {
    page = Math.min(firstPage, 10000);
  } else if (typeof firstPage === 'string' && /^\d+$/.test(firstPage.trim())) {
    const parsedNum = Number.parseInt(firstPage.trim(), 10);
    if (Number.isSafeInteger(parsedNum) && parsedNum >= 1) {
      page = Math.min(parsedNum, 10000);
    }
  }

  const pageSize =
    typeof raw.pageSize === 'number' && Number.isInteger(raw.pageSize) && raw.pageSize >= 1
      ? Math.min(raw.pageSize, 50)
      : DEFAULT_ADMIN_CATALOG_PAGE_SIZE;

  return { filter, sort, query, page, pageSize };
}

export interface AdminCategorySummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface AdminProductImageItem {
  id: string;
  r2Key: string;
  url: string | null;
  altText: string;
  isDecorative: boolean;
  isPrimary: boolean;
  isHoverAlt: boolean;
  sortOrder: number;
}

export interface AdminProductListItem {
  id: string;
  slug: string;
  sku: string;
  title: string;
  subtitle: string | null;
  description: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  weightGrams: number;
  shippingFormat: ShippingFormat;
  saleMode: ProductSaleMode;
  stockQuantity: number;
  preorderQuota: number;
  preorderSoldCount: number;
  pendingPreorderOwedUnits: number;
  preorderShipWindow: string | null;
  lowStockThreshold: number;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  hasOrderOrReservationRefs: boolean;
  categoryIds: string[];
  categories: Array<{ id: string; slug: string; name: string; isActive: boolean }>;
  images: AdminProductImageItem[];
  availability: ProductAvailabilityResult;
}

export interface AdminCatalogListingResult {
  categories: AdminCategorySummary[];
  items: AdminProductListItem[];
  filter: AdminProductFilter;
  sort: AdminProductSort;
  query: string | null;
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface AdminProductDeleteResult {
  mode: 'soft_deleted' | 'hard_deleted';
  slug: string;
}
