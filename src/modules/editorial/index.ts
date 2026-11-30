import { actionError, actionOk, type ActionResult } from '@/lib/action-result';
import { buildRateLimitKey } from '@/lib/client-ip';
import { isSafeLinkHref, resolveMediaUrl } from '@/lib/media-url';
import type { EmailSender } from '@/ports';
import {
  DEFAULT_EDITORIAL_PAGES,
  EDITORIAL_PAGE_SLUGS,
  type EditorialPageSeed,
  type EditorialPageSlug,
} from './defaults';
import {
  buildFaqRenderNodes,
  parseInlineMarkdown,
  parseStrictMarkdown,
  type FaqRenderNode,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
} from './markdown';
import type {
  CreateContactRequestRecordInput,
  EditorialRepository,
  RateLimitConsumeInput,
  RateLimitConsumeResult,
  RateLimitStore,
} from './repository';
import {
  CONTACT_SUBJECTS,
  CONTACT_SUBJECT_LABELS,
  bannerPlacementSchema,
  composeContactMessage,
  contactFormInputSchema,
  editorialBannerSchema,
  editorialPageSchema,
  editorialPageSlugSchema,
  resolveInitialContactSubject,
  type ContactFormInput,
  type ContactSubject,
  type ContactSubmissionResult,
  type EditorialBanner,
  type EditorialPageContent,
  type HomeShowcaseData,
  type StorefrontBanner,
} from './schema';

export {
  CONTACT_SUBJECTS,
  CONTACT_SUBJECT_LABELS,
  DEFAULT_EDITORIAL_PAGES,
  EDITORIAL_PAGE_SLUGS,
  bannerPlacementSchema,
  buildFaqRenderNodes,
  composeContactMessage,
  contactFormInputSchema,
  editorialBannerSchema,
  editorialPageSchema,
  editorialPageSlugSchema,
  parseInlineMarkdown,
  parseStrictMarkdown,
  resolveInitialContactSubject,
};

export type {
  ContactFormInput,
  ContactSubject,
  ContactSubmissionResult,
  CreateContactRequestRecordInput,
  EditorialBanner,
  EditorialPageContent,
  EditorialPageSeed,
  EditorialPageSlug,
  EditorialRepository,
  FaqRenderNode,
  HomeShowcaseData,
  MarkdownBlockNode,
  MarkdownInlineNode,
  RateLimitConsumeInput,
  RateLimitConsumeResult,
  RateLimitStore,
  StorefrontBanner,
};

const CONTACT_RATE_LIMIT_MAX = 5;
const CONTACT_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function toStorefrontBanner(banner: EditorialBanner): StorefrontBanner {
  const desktopImageUrl = resolveMediaUrl(banner.r2KeyDesktop);
  const mobileImageUrl = resolveMediaUrl(banner.r2KeyMobile);
  const safeCtaHref = isSafeLinkHref(banner.ctaHref) ? banner.ctaHref.trim() : null;
  const trimmedCtaLabel = banner.ctaLabel?.trim() || null;

  return {
    id: banner.id,
    placement: banner.placement,
    title: banner.title,
    subtitle: banner.subtitle,
    ctaLabel: safeCtaHref ? trimmedCtaLabel : null,
    ctaHref: safeCtaHref,
    desktopImageUrl,
    mobileImageUrl,
    altText: banner.isDecorative ? '' : (banner.altText ?? banner.title),
    isDecorative: banner.isDecorative,
    sortOrder: banner.sortOrder,
  };
}

function toDefaultPageContent(slug: EditorialPageSlug): EditorialPageContent {
  const seed = DEFAULT_EDITORIAL_PAGES[slug];
  return {
    slug: seed.slug,
    title: seed.title,
    subtitle: seed.subtitle,
    bodyMarkdown: seed.bodyMarkdown,
    seoDescription: seed.seoDescription,
    updatedAt: new Date(0),
  };
}

export interface EditorialModule {
  getHomeShowcase(now?: Date): Promise<HomeShowcaseData>;
  getActiveAnnouncement(now?: Date): Promise<StorefrontBanner | null>;
  getEditorialPage(slug: EditorialPageSlug): Promise<EditorialPageContent>;
  submitContactRequest(
    rawInput: unknown,
    clientIpKey: string,
  ): Promise<ActionResult<ContactSubmissionResult>>;
}

export interface EditorialModuleDeps {
  repository: EditorialRepository;
  rateLimitStore: RateLimitStore;
  emailSender: EmailSender;
  getAlertEmail: () => Promise<string>;
}

/**
 * Editorial & static-pages domain module adhering to AD-1 (zero direct infra imports).
 */
export function createEditorialModule(deps: EditorialModuleDeps): EditorialModule {
  async function loadValidatedBanners(now: Date): Promise<StorefrontBanner[]> {
    const rows = await deps.repository.findActiveBanners(now);
    const valid: StorefrontBanner[] = [];

    for (const row of rows) {
      const parsed = editorialBannerSchema.safeParse(row);
      if (!parsed.success) {
        console.warn('[editorial] skipped invalid editorial_banners row');
        continue;
      }

      const banner = parsed.data;
      if (!banner.isActive) {
        continue;
      }
      if (banner.startsAt && banner.startsAt.getTime() > now.getTime()) {
        continue;
      }
      if (banner.endsAt && banner.endsAt.getTime() < now.getTime()) {
        continue;
      }

      valid.push(toStorefrontBanner(banner));
    }

    return valid.sort((a, b) => a.sortOrder - b.sortOrder);
  }

  return {
    async getHomeShowcase(now = new Date()): Promise<HomeShowcaseData> {
      try {
        const banners = await loadValidatedBanners(now);
        const announcement =
          banners.find((banner) => banner.placement === 'ANNOUNCEMENT') ?? null;
        const heroSlides = banners
          .filter((banner) => banner.placement === 'HERO')
          .slice(0, 3);
        const collectionCards = banners
          .filter((banner) => banner.placement === 'COLLECTION_CARD')
          .slice(0, 4);

        return {
          announcement,
          heroSlides,
          collectionCards,
        };
      } catch {
        console.warn('[editorial] unable to load home showcase, using empty fallback');
        return {
          announcement: null,
          heroSlides: [],
          collectionCards: [],
        };
      }
    },

    async getActiveAnnouncement(now = new Date()): Promise<StorefrontBanner | null> {
      try {
        const banners = await loadValidatedBanners(now);
        return banners.find((banner) => banner.placement === 'ANNOUNCEMENT') ?? null;
      } catch {
        return null;
      }
    },

    async getEditorialPage(slug: EditorialPageSlug): Promise<EditorialPageContent> {
      try {
        const row = await deps.repository.findPageBySlug(slug);
        if (!row) {
          return toDefaultPageContent(slug);
        }
        const parsed = editorialPageSchema.safeParse(row);
        if (!parsed.success) {
          console.warn('[editorial] invalid editorial_pages row, falling back to default');
          return toDefaultPageContent(slug);
        }
        return parsed.data;
      } catch {
        console.warn('[editorial] unable to load editorial page, falling back to default');
        return toDefaultPageContent(slug);
      }
    },

    async submitContactRequest(
      rawInput: unknown,
      clientIpKey: string,
    ): Promise<ActionResult<ContactSubmissionResult>> {
      const parsed = contactFormInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        let firstField: string | undefined;

        for (const issue of parsed.error.issues) {
          const pathKey = issue.path[0];
          if (typeof pathKey === 'string' && !fieldErrors[pathKey]) {
            fieldErrors[pathKey] = issue.message;
            firstField ??= pathKey;
          }
        }

        return actionError(
          'VALIDATION_ERROR',
          'Veuillez vérifier les informations saisies avant d’envoyer votre message.',
          {
            field: firstField,
            fieldErrors,
          },
        );
      }

      const data = parsed.data;
      const composedMessage = composeContactMessage(data);

      try {
        const rateResult = await deps.rateLimitStore.consume({
          key: buildRateLimitKey('contact', clientIpKey),
          limit: CONTACT_RATE_LIMIT_MAX,
          windowSeconds: CONTACT_RATE_LIMIT_WINDOW_SECONDS,
        });

        if (!rateResult.allowed) {
          return actionError(
            'RATE_LIMITED',
            'Vous avez atteint la limite de 5 envois par tranche de 15 minutes. Merci de patienter avant de renvoyer un message.',
          );
        }
      } catch {
        console.error('[editorial] contact rate-limit check failed');
        return actionError(
          'INTERNAL_ERROR',
          'Le service de messagerie est momentanément indisponible. Merci de réessayer dans quelques instants.',
        );
      }

      let created;
      try {
        created = await deps.repository.createContactRequest({
          name: data.name,
          email: data.email,
          subject: data.subject,
          orderReference: data.orderReference,
          message: composedMessage,
        });
      } catch {
        console.error('[editorial] failed to persist contact_requests record');
        return actionError(
          'INTERNAL_ERROR',
          'Impossible d’enregistrer votre message pour le moment. Vos saisies sont conservées, vous pouvez réessayer.',
        );
      }

      const subjectLabel = CONTACT_SUBJECT_LABELS[data.subject];

      // Non-blocking notification email (never fail /contact submission if email delivery fails)
      try {
        const recipient = await deps.getAlertEmail();
        const safeRef = data.orderReference ? escapeHtml(data.orderReference) : 'Aucune';
        const textBody = [
          `Nouveau message reçu sur PARFUM DU CIEL`,
          `Objet : ${subjectLabel}`,
          `Nom : ${data.name}`,
          `E-mail : ${data.email}`,
          `Référence commande : ${data.orderReference ?? 'Aucune'}`,
          '',
          composedMessage,
        ].join('\n');

        const htmlBody = [
          `<p><strong>Nouveau message reçu sur PARFUM DU CIEL</strong></p>`,
          `<p><strong>Objet :</strong> ${escapeHtml(subjectLabel)}<br/>`,
          `<strong>Nom :</strong> ${escapeHtml(data.name)}<br/>`,
          `<strong>E-mail :</strong> ${escapeHtml(data.email)}<br/>`,
          `<strong>Référence commande :</strong> ${safeRef}</p>`,
          `<p>${escapeHtml(composedMessage).replaceAll('\n', '<br/>')}</p>`,
        ].join('');

        await deps.emailSender.send({
          to: recipient,
          replyTo: data.email,
          subject: `[PARFUM DU CIEL] ${subjectLabel}`,
          text: textBody,
          html: htmlBody,
          tags: ['contact-request', data.subject],
        });
      } catch {
        // Log strictly without PII
        console.warn('[editorial] contact notification email delivery failed');
      }

      return actionOk({
        requestId: created.id,
        submittedAt: created.createdAt.toISOString(),
        subjectLabel,
      });
    },
  };
}
