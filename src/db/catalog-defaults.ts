export interface DefaultCategorySeed {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}

export interface DefaultProductImageSeed {
  r2Key: string;
  altText: string | null;
  isDecorative: boolean;
  isPrimary: boolean;
  isHoverAlt: boolean;
  sortOrder: number;
}

export interface DefaultProductSeed {
  slug: string;
  sku: string;
  title: string;
  subtitle: string;
  description: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  weightGrams: number;
  shippingFormat: 'STANDARD' | 'GRAND_FORMAT';
  saleMode: 'CLASSIC' | 'PREORDER';
  stockQuantity: number;
  preorderQuota: number;
  preorderSoldCount: number;
  preorderShipWindow: string | null;
  lowStockThreshold: number;
  isFeatured: boolean;
  sortOrder: number;
  categorySlugs: readonly string[];
  images: readonly DefaultProductImageSeed[];
}

export const DEFAULT_CATALOG_CATEGORIES: readonly DefaultCategorySeed[] = [
  {
    slug: 'agendas-2027',
    name: 'Agendas 2027',
    description:
      'Agendas semainiers et quotidiens illustrés à la main pour accompagner votre année 2027.',
    sortOrder: 1,
  },
  {
    slug: 'calendriers-2027',
    name: 'Calendriers 2027',
    description:
      'Calendriers muraux et de bureau imprimés en France sur papier d’art certifié.',
    sortOrder: 2,
  },
  {
    slug: 'accessoires',
    name: 'Accessoires',
    description:
      'Papeterie délicate, marque-pages dorés à chaud et carnets assortis aux éditions 2027.',
    sortOrder: 3,
  },
];

export const DEFAULT_CATALOG_PRODUCTS: readonly DefaultProductSeed[] = [
  {
    slug: 'agenda-2027-essentiel',
    sku: 'PDC-2027-AG-001',
    title: 'Agenda 2027 — L’Essentiel',
    subtitle: 'Semainier illustré · Couverture lin rose poudré & dorure à chaud',
    description:
      "Conçu et illustré à la main par PARFUM DU CIEL, l'Agenda 2027 L'Essentiel vous accompagne semaine après semaine avec des pages de réflexion mensuelle, un ruban marque-page satiné et un papier ivoire 120 g/m² agréable à la plume.",
    priceCents: 3200,
    compareAtPriceCents: 3800,
    weightGrams: 420,
    shippingFormat: 'STANDARD',
    saleMode: 'PREORDER',
    stockQuantity: 0,
    preorderQuota: 80,
    preorderSoldCount: 18,
    preorderShipWindow: 'Expédition estimée mi-décembre 2026',
    lowStockThreshold: 5,
    isFeatured: true,
    sortOrder: 1,
    categorySlugs: ['agendas-2027'],
    images: [
      {
        r2Key: '/images/demo/agenda-essentiel-1.png',
        altText: 'Agenda 2027 L’Essentiel — vue de couverture en lin rose poudré et dorure',
        isDecorative: false,
        isPrimary: true,
        isHoverAlt: false,
        sortOrder: 0,
      },
      {
        r2Key: '/images/demo/agenda-essentiel-2.png',
        altText: 'Agenda 2027 L’Essentiel — double page intérieure semainier illustrée',
        isDecorative: false,
        isPrimary: false,
        isHoverAlt: true,
        sortOrder: 1,
      },
    ],
  },
  {
    slug: 'calendrier-2027-botanique',
    sku: 'PDC-2027-CAL-001',
    title: 'Calendrier 2027 — Botanique & Lumière',
    subtitle: '12 planches mensuelles A4 · Papier texturé 250 g/m²',
    description:
      'Douze illustrations botaniques inédites peintes à l’aquarelle et imprimées en petite série sur papier texturé crème. Chaque feuillet est pensé pour être encadré à la fin du mois.',
    priceCents: 2400,
    compareAtPriceCents: null,
    weightGrams: 280,
    shippingFormat: 'STANDARD',
    saleMode: 'CLASSIC',
    stockQuantity: 35,
    preorderQuota: 0,
    preorderSoldCount: 0,
    preorderShipWindow: null,
    lowStockThreshold: 4,
    isFeatured: true,
    sortOrder: 2,
    categorySlugs: ['calendriers-2027'],
    images: [
      {
        r2Key: '/images/demo/calendrier-botanique-1.png',
        altText: 'Calendrier 2027 Botanique & Lumière — couverture illustrée',
        isDecorative: false,
        isPrimary: true,
        isHoverAlt: false,
        sortOrder: 0,
      },
      {
        r2Key: '/images/demo/calendrier-botanique-2.png',
        altText: 'Calendrier 2027 Botanique & Lumière — détail de planche aquarelle',
        isDecorative: false,
        isPrimary: false,
        isHoverAlt: true,
        sortOrder: 1,
      },
    ],
  },
  {
    slug: 'grand-calendrier-mural-2027',
    sku: 'PDC-2027-CAL-002',
    title: 'Grand Calendrier Mural 2027 — Édition Atelier',
    subtitle: 'Grand format 35 × 50 cm · Reliure spirale laiton',
    description:
      'Notre calendrier grand format offrant une large lisibilité mensuelle et des enluminures saisonnières dorées. Expédié sous étui cartonné renforcé adapté au grand format.',
    priceCents: 3600,
    compareAtPriceCents: null,
    weightGrams: 540,
    shippingFormat: 'GRAND_FORMAT',
    saleMode: 'CLASSIC',
    stockQuantity: 18,
    preorderQuota: 0,
    preorderSoldCount: 0,
    preorderShipWindow: null,
    lowStockThreshold: 3,
    isFeatured: true,
    sortOrder: 3,
    categorySlugs: ['calendriers-2027'],
    images: [
      {
        r2Key: '/images/demo/grand-calendrier-1.png',
        altText: 'Grand Calendrier Mural 2027 Édition Atelier — vue d’ensemble',
        isDecorative: false,
        isPrimary: true,
        isHoverAlt: false,
        sortOrder: 0,
      },
      {
        r2Key: '/images/demo/grand-calendrier-2.png',
        altText: 'Grand Calendrier Mural 2027 Édition Atelier — détail reliure laiton',
        isDecorative: false,
        isPrimary: false,
        isHoverAlt: true,
        sortOrder: 1,
      },
    ],
  },
  {
    slug: 'marque-page-dore-edition-2027',
    sku: 'PDC-2027-ACC-001',
    title: 'Marque-page Doré à Chaud — Édition Collector',
    subtitle: 'Carton coton 400 g/m² · Pompon soie rose poudré',
    description:
      'Un marque-page délicat rehaussé d’un motif céleste à la feuille d’or et d’un pompon assorti. Édition limitée 2027 en attendant le prochain réassort.',
    priceCents: 1200,
    compareAtPriceCents: null,
    weightGrams: 45,
    shippingFormat: 'STANDARD',
    saleMode: 'CLASSIC',
    stockQuantity: 0,
    preorderQuota: 0,
    preorderSoldCount: 0,
    preorderShipWindow: null,
    lowStockThreshold: 3,
    isFeatured: true,
    sortOrder: 4,
    categorySlugs: ['accessoires'],
    images: [
      {
        r2Key: '/images/demo/marque-page-collector-1.png',
        altText: 'Marque-page Doré à Chaud Édition Collector 2027',
        isDecorative: false,
        isPrimary: true,
        isHoverAlt: false,
        sortOrder: 0,
      },
    ],
  },
];
