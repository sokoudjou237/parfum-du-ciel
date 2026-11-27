import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const editorialBannerPlacementEnum = pgEnum('editorial_banner_placement', [
  'ANNOUNCEMENT',
  'HERO',
  'COLLECTION_CARD',
]);

export type EditorialBannerPlacement = (typeof editorialBannerPlacementEnum.enumValues)[number];

/**
 * Scheduled editorial banners for storefront home:
 * - ANNOUNCEMENT: top blush announcement bar
 * - HERO: 1-3 full-bleed hero slides
 * - COLLECTION_CARD: 2-4 editorial collection cards (3:4)
 */
export const editorialBanners = pgTable(
  'editorial_banners',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    placement: editorialBannerPlacementEnum('placement').notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    ctaLabel: text('cta_label'),
    ctaHref: text('cta_href'),
    r2KeyDesktop: text('r2_key_desktop'),
    r2KeyMobile: text('r2_key_mobile'),
    altText: text('alt_text'),
    isDecorative: boolean('is_decorative').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('editorial_banners_active_window_idx').on(
      table.placement,
      table.isActive,
      table.sortOrder,
    ),
  ],
);

export type EditorialBannerRow = typeof editorialBanners.$inferSelect;
export type NewEditorialBannerRow = typeof editorialBanners.$inferInsert;

/**
 * Five fixed editorial pages seeded idempotently:
 * a-propos, faq, contact, cgv, mentions-legales.
 */
export const editorialPages = pgTable('editorial_pages', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  bodyMarkdown: text('body_markdown').notNull(),
  seoDescription: text('seo_description'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type EditorialPageRow = typeof editorialPages.$inferSelect;
export type NewEditorialPageRow = typeof editorialPages.$inferInsert;

/**
 * Customer contact & RGPD inquiries submitted via /contact.
 */
export const contactRequests = pgTable(
  'contact_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    subject: text('subject').notNull(),
    orderReference: text('order_reference'),
    message: text('message').notNull(),
    status: text('status').notNull().default('NEW'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('contact_requests_created_at_idx').on(table.createdAt)],
);

export type ContactRequestRow = typeof contactRequests.$inferSelect;
export type NewContactRequestRow = typeof contactRequests.$inferInsert;
