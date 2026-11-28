export const CACHE_TAGS = {
  STORE_SETTINGS: 'store-settings',
  EDITORIAL_BANNERS: 'editorial-banners',
  EDITORIAL_PAGES: 'editorial-pages',
  editorialPage: (slug: string) => `editorial-page:${slug}`,
  CATALOG_CATEGORIES: 'catalog-categories',
  CATALOG_PRODUCTS: 'catalog-products',
  PROMOTIONS: 'promotions',
  SHIPPING: 'shipping',
  catalogCollection: (slug: string) => `catalog-collection:${slug}`,
  catalogProduct: (slug: string) => `catalog-product:${slug}`,
} as const;
