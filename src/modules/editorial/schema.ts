import { z } from 'zod';
import type { EditorialBannerRow, EditorialPageRow } from '@/db/schema';
import {
  CONTACT_SUBJECTS,
  CONTACT_SUBJECT_LABELS,
  type ContactSubject,
} from '@/lib/contact-subjects';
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

export { CONTACT_SUBJECTS, CONTACT_SUBJECT_LABELS, type ContactSubject };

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

const noLineBreak = (label: string) => ({
  message: `${label} ne doit pas contenir de saut de ligne.`,
});

function optionalBoundedText(max: number, tooLong: string, label: string) {
  return z
    .string()
    .trim()
    .max(max, tooLong)
    .refine((val) => !/[\r\n]/.test(val), noLineBreak(label))
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null));
}

function isRealIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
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
  eventName: optionalBoundedText(
    160,
    'Le nom de l’événement ne doit pas dépasser 160 caractères.',
    'Le nom de l’événement',
  ),
  eventDate: optionalBoundedText(
    10,
    'La date souhaitée doit être au format AAAA-MM-JJ.',
    'La date souhaitée',
  ).refine((val) => val === null || isRealIsoDate(val), {
    message: 'La date souhaitée doit être une date valide au format AAAA-MM-JJ.',
  }),
  eventLocation: optionalBoundedText(
    200,
    'Le lieu ne doit pas dépasser 200 caractères.',
    'Le lieu',
  ),
  eventAttendees: z
    .union([z.string(), z.number()])
    .nullish()
    .transform((value) => (value === null || value === undefined ? '' : String(value).trim()))
    .refine((val) => val === '' || (/^\d{1,6}$/.test(val) && Number(val) >= 1), {
      message: 'Le nombre de participants doit être un nombre entier positif.',
    })
    .transform((val) => (val === '' ? null : Number(val))),
}).superRefine((value, ctx) => {
  if (value.subject !== 'invitation') {
    return;
  }
  const required: Array<[keyof typeof value, string]> = [
    ['eventName', 'Veuillez indiquer le nom de l’événement.'],
    ['eventDate', 'Veuillez indiquer la date souhaitée.'],
    ['eventLocation', 'Veuillez indiquer le lieu de l’événement.'],
  ];
  for (const [field, message] of required) {
    if (!value[field]) {
      ctx.addIssue({ code: 'custom', path: [field], message });
    }
  }
});

/** Compose the stored/emailed message; invitation details are appended as labelled lines. */
export function composeContactMessage(data: ContactFormInput): string {
  if (data.subject !== 'invitation') {
    return data.message;
  }
  const lines = [
    `Nom de l’événement : ${data.eventName ?? ''}`,
    `Date souhaitée : ${data.eventDate ?? ''}`,
    `Lieu : ${data.eventLocation ?? ''}`,
    `Nombre approximatif de participants : ${data.eventAttendees ?? 'Non précisé'}`,
  ];
  return `${data.message}\n\n${lines.join('\n')}`;
}

export type ContactFormInput = z.infer<typeof contactFormInputSchema>;

export interface ContactSubmissionResult {
  requestId: string;
  submittedAt: string;
  subjectLabel: string;
}
