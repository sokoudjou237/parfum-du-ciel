import { z } from 'zod';
import type { EditorialBannerRow, EditorialPageRow } from '@/db/schema';
import { isValidMediaKey } from '@/lib/media-url';
import { EDITORIAL_PAGE_SLUGS, type EditorialPageSlug } from './defaults';

export const bannerPlacementSchema = z.enum(['ANNOUNCEMENT', 'HERO', 'COLLECTION_CARD']);

export const editorialPageSlugSchema = z.enum(EDITORIAL_PAGE_SLUGS);

function emptyStringToNull(value: unknown): unknown {
  if (typeof value === 'string' && value.trim().length === 0) {
    return null;
  }
  return value;
}

export const editorialBannerSchema = z
  .object({
    id: z.string().min(1),
    placement: bannerPlacementSchema,
    title: z.string().trim().min(1).max(200),
    subtitle: z.preprocess(emptyStringToNull, z.string().trim().max(320).nullable()),
    ctaLabel: z.preprocess(emptyStringToNull, z.string().trim().max(80).nullable()),
    ctaHref: z.preprocess(emptyStringToNull, z.string().trim().max(500).nullable()),
    r2KeyDesktop: z.preprocess(
      emptyStringToNull,
      z
        .string()
        .trim()
        .refine((key) => isValidMediaKey(key), {
          message: 'r2KeyDesktop must be a valid non-SVG media key',
        })
        .nullable(),
    ),
    r2KeyMobile: z.preprocess(
      emptyStringToNull,
      z
        .string()
        .trim()
        .refine((key) => isValidMediaKey(key), {
          message: 'r2KeyMobile must be a valid non-SVG media key',
        })
        .nullable(),
    ),
    altText: z.preprocess(emptyStringToNull, z.string().trim().max(240).nullable()),
    isDecorative: z.boolean(),
    sortOrder: z.number().int(),
    isActive: z.boolean(),
    startsAt: z.coerce.date().nullable(),
    endsAt: z.coerce.date().nullable(),
    createdAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
  })
  .superRefine((value, ctx) => {
    const hasImage = Boolean(value.r2KeyDesktop || value.r2KeyMobile);
    if (hasImage && !value.isDecorative && (!value.altText || value.altText.trim().length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['altText'],
        message: 'altText is required for non-decorative banners with images',
      });
    }
  }) satisfies z.ZodType<EditorialBannerRow>;

export type EditorialBanner = z.infer<typeof editorialBannerSchema>;

export interface StorefrontBanner {
  id: string;
  placement: EditorialBanner['placement'];
  title: string;
  subtitle: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  desktopImageUrl: string | null;
  mobileImageUrl: string | null;
  altText: string;
  isDecorative: boolean;
  sortOrder: number;
}

export interface HomeShowcaseData {
  announcement: StorefrontBanner | null;
  heroSlides: StorefrontBanner[];
  collectionCards: StorefrontBanner[];
}

export const editorialPageSchema = z.object({
  id: z.string().min(1),
  slug: editorialPageSlugSchema,
  title: z.string().trim().min(1).max(200),
  subtitle: z.preprocess(emptyStringToNull, z.string().trim().max(320).nullable()),
  bodyMarkdown: z.string().min(1),
  seoDescription: z.preprocess(emptyStringToNull, z.string().trim().max(320).nullable()),
  updatedAt: z.coerce.date(),
}) satisfies z.ZodType<Omit<EditorialPageRow, 'slug'> & { slug: EditorialPageSlug }>;

export interface EditorialPageContent {
  slug: EditorialPageSlug;
  title: string;
  subtitle: string | null;
  bodyMarkdown: string;
  seoDescription: string | null;
  updatedAt: Date;
}

export const CONTACT_SUBJECTS = ['commande', 'creation', 'rgpd', 'autre'] as const;
export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];

export const CONTACT_SUBJECT_LABELS: Record<ContactSubject, string> = {
  commande: 'Question sur une commande ou un retrait Toulouse',
  creation: 'Information sur nos agendas & calendriers 2027',
  rgpd: 'Demande RGPD (export / effacement)',
  autre: 'Autre demande',
};

export function resolveInitialContactSubject(rawParam: string | string[] | undefined): ContactSubject {
  const value = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  if (!value) {
    return 'commande';
  }
  const normalized = value.trim().toLowerCase();
  if ((CONTACT_SUBJECTS as readonly string[]).includes(normalized)) {
    return normalized as ContactSubject;
  }
  return 'commande';
}

export const contactFormInputSchema = z.object({
  name: z
    .string({ error: 'Veuillez indiquer votre nom.' })
    .trim()
    .min(2, 'Veuillez indiquer votre nom (2 caractères minimum).')
    .max(120, 'Votre nom ne doit pas dépasser 120 caractères.')
    .refine((val) => !/[\r\n]/.test(val), {
      message: 'Votre nom ne doit pas contenir de saut de ligne.',
    }),
  email: z
    .string({ error: 'Veuillez saisir votre adresse e-mail.' })
    .trim()
    .toLowerCase()
    .max(180, 'Votre adresse e-mail est trop longue.')
    .email('Veuillez saisir une adresse e-mail valide.'),
  subject: z.enum(CONTACT_SUBJECTS, {
    error: 'Veuillez sélectionner un objet pour votre demande.',
  }),
  orderReference: z
    .string()
    .trim()
    .max(60, 'La référence de commande ne doit pas dépasser 60 caractères.')
    .refine((val) => !/[\r\n]/.test(val), {
      message: 'La référence de commande ne doit pas contenir de saut de ligne.',
    })
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null)),
  message: z
    .string({ error: 'Veuillez rédiger votre message.' })
    .trim()
    .min(10, 'Votre message doit contenir au moins 10 caractères.')
    .max(3000, 'Votre message ne doit pas dépasser 3000 caractères.'),
});

export type ContactFormInput = z.infer<typeof contactFormInputSchema>;

export interface ContactSubmissionResult {
  requestId: string;
  submittedAt: string;
  subjectLabel: string;
}
