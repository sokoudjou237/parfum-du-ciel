export const CACHE_TAGS = {
  STORE_SETTINGS: 'store-settings',
  EDITORIAL_BANNERS: 'editorial-banners',
  EDITORIAL_PAGES: 'editorial-pages',
  editorialPage: (slug: string) => `editorial-page:${slug}`,
} as const;
