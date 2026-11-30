import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EditorialBannerRow, EditorialPageRow } from '@/db/schema';
import {
  contactFormInputSchema,
  createEditorialModule,
  DEFAULT_EDITORIAL_PAGES,
  EDITORIAL_PAGE_SLUGS,
  editorialBannerSchema,
  resolveInitialContactSubject,
  type EditorialRepository,
  type RateLimitStore,
} from '@/modules/editorial';
import type { EmailSender } from '@/ports';

const ROOT = path.resolve(__dirname, '../..');

function makeBannerRow(overrides: Partial<EditorialBannerRow> = {}): EditorialBannerRow {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    placement: 'HERO',
    title: 'Collection Automne 2027',
    subtitle: 'Édition limitée',
    ctaLabel: 'Découvrir',
    ctaHref: '/collections/toutes',
    r2KeyDesktop: '/images/logo.jpeg',
    r2KeyMobile: null,
    altText: 'Couverture agenda 2027',
    isDecorative: false,
    sortOrder: 0,
    isActive: true,
    startsAt: null,
    endsAt: null,
    createdAt: new Date('2026-11-20T00:00:00Z'),
    updatedAt: new Date('2026-11-20T00:00:00Z'),
    ...overrides,
  };
}

function createMemoryDeps(overrides?: {
  banners?: EditorialBannerRow[];
  page?: EditorialPageRow | null;
  rateLimitMax?: number;
  emailShouldFail?: boolean;
}) {
  let currentCount = 0;
  const max = overrides?.rateLimitMax ?? 5;

  const repository: EditorialRepository = {
    findActiveBanners: vi.fn().mockResolvedValue(overrides?.banners ?? []),
    findPageBySlug: vi.fn().mockResolvedValue(overrides?.page ?? null),
    createContactRequest: vi.fn().mockImplementation(async (input) => ({
      id: 'req-123',
      ...input,
      status: 'NEW',
      createdAt: new Date('2026-11-27T12:00:00Z'),
    })),
  };

  const rateLimitStore: RateLimitStore = {
    consume: vi.fn().mockImplementation(async ({ limit }) => {
      currentCount += 1;
      const effectiveLimit = limit ?? max;
      return {
        allowed: currentCount <= effectiveLimit,
        count: currentCount,
        remaining: Math.max(0, effectiveLimit - currentCount),
        resetAt: new Date('2026-11-27T12:15:00Z'),
      };
    }),
  };

  const emailSender: EmailSender = {
    send: overrides?.emailShouldFail
      ? vi.fn().mockRejectedValue(new Error('Resend timeout'))
      : vi.fn().mockResolvedValue({ messageId: 'msg-1' }),
  };

  return {
    repository,
    rateLimitStore,
    emailSender,
    mod: createEditorialModule({
      repository,
      rateLimitStore,
      emailSender,
      getAlertEmail: async () => 'contact@parfumduciel.fr',
    }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  vi.doUnmock('postgres');
  vi.doUnmock('drizzle-orm/postgres-js');
  vi.doUnmock('resend');
});

describe('editorial SQL migration, defaults & module behaviour', () => {
  it('declares rate_limits as CREATE UNLOGGED TABLE in Drizzle SQL migration', () => {
    const drizzleDir = path.join(ROOT, 'drizzle');
    const sqlFiles = fs
      .readdirSync(drizzleDir)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => fs.readFileSync(path.join(drizzleDir, name), 'utf8'))
      .join('\n');

    expect(sqlFiles).toContain('CREATE UNLOGGED TABLE "rate_limits"');
    expect(sqlFiles).toContain('CREATE TABLE "editorial_banners"');
    expect(sqlFiles).toContain('CREATE TABLE "editorial_pages"');
    expect(sqlFiles).toContain('CREATE TABLE "contact_requests"');
  });

  it('normalizes empty banner strings to null, strips unsafe ctaHref without dropping cards, and filters by NOW()', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const now = new Date('2026-11-27T12:00:00Z');

    const emptyStringsParsed = editorialBannerSchema.safeParse(
      makeBannerRow({
        subtitle: '',
        ctaLabel: '   ',
        ctaHref: '',
        r2KeyDesktop: '',
        r2KeyMobile: '',
        altText: '',
      }),
    );
    expect(emptyStringsParsed.success).toBe(true);
    if (emptyStringsParsed.success) {
      expect(emptyStringsParsed.data.subtitle).toBeNull();
      expect(emptyStringsParsed.data.ctaLabel).toBeNull();
      expect(emptyStringsParsed.data.ctaHref).toBeNull();
      expect(emptyStringsParsed.data.r2KeyDesktop).toBeNull();
    }

    const { mod } = createMemoryDeps({
      banners: [
        makeBannerRow({
          id: 'ann-active',
          placement: 'ANNOUNCEMENT',
          title: 'Livraison offerte dès 60 €',
          r2KeyDesktop: null,
          altText: null,
          startsAt: new Date('2026-11-27T00:00:00Z'),
          endsAt: new Date('2026-11-28T00:00:00Z'),
        }),
        makeBannerRow({
          id: 'hero-expired',
          placement: 'HERO',
          title: 'Expirée',
          endsAt: new Date('2026-11-26T23:59:59Z'),
        }),
        makeBannerRow({
          id: 'hero-1',
          placement: 'HERO',
          title: 'Slide 1',
          ctaLabel: '   ',
          sortOrder: 1,
        }),
        makeBannerRow({
          id: 'hero-invalid-alt',
          placement: 'HERO',
          title: 'Sans alt',
          altText: null,
          isDecorative: false,
          sortOrder: 2,
        }),
        makeBannerRow({
          id: 'card-unsafe-link',
          placement: 'COLLECTION_CARD',
          title: 'Agendas',
          ctaLabel: 'Voir',
          ctaHref: 'javascript:alert(1)',
          sortOrder: 1,
        }),
      ],
    });

    const showcase = await mod.getHomeShowcase(now);
    expect(showcase.announcement?.id).toBe('ann-active');
    expect(showcase.heroSlides.map((s) => s.id)).toEqual(['hero-1']);
    expect(showcase.heroSlides[0]?.ctaLabel).toBeNull();
    expect(showcase.collectionCards).toHaveLength(1);
    expect(showcase.collectionCards[0]?.ctaHref).toBeNull();
    expect(showcase.collectionCards[0]?.ctaLabel).toBeNull();
    expect(warnSpy).toHaveBeenCalled();

    // DB failure falls back silently
    const failingDeps = createMemoryDeps();
    (failingDeps.repository.findActiveBanners as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('DB down'),
    );
    await expect(failingDeps.mod.getActiveAnnouncement(now)).resolves.toBeNull();
    await expect(failingDeps.mod.getHomeShowcase(now)).resolves.toEqual({
      announcement: null,
      heroSlides: [],
      collectionCards: [],
    });
  });

  it('resolves ?objet=rgpd, returns persisted EditorialPageRow, and falls back to fixed defaults', async () => {
    expect(resolveInitialContactSubject('rgpd')).toBe('rgpd');
    expect(resolveInitialContactSubject('RGPD')).toBe('rgpd');
    expect(resolveInitialContactSubject('unknown')).toBe('commande');
    expect(resolveInitialContactSubject(undefined)).toBe('commande');

    const persistedPage: EditorialPageRow = {
      id: 'page-1',
      slug: 'a-propos',
      title: 'À propos personnalisé',
      subtitle: 'Sous-titre DB',
      bodyMarkdown: '## Contenu en base',
      seoDescription: 'SEO DB',
      updatedAt: new Date('2026-11-27T10:00:00Z'),
    };
    const dbPageDeps = createMemoryDeps({ page: persistedPage });
    const loadedPersisted = await dbPageDeps.mod.getEditorialPage('a-propos');
    expect(loadedPersisted.title).toBe('À propos personnalisé');
    expect(loadedPersisted.bodyMarkdown).toBe('## Contenu en base');

    const { mod } = createMemoryDeps({ page: null });
    const mentions = await mod.getEditorialPage('mentions-legales');
    expect(mentions.bodyMarkdown).toBe(DEFAULT_EDITORIAL_PAGES['mentions-legales'].bodyMarkdown);
    expect(mentions.bodyMarkdown).toContain('/contact?objet=rgpd');
    expect(mentions.bodyMarkdown).toContain('Union européenne');
    expect(mentions.bodyMarkdown).toContain('cookies techniques');
    expect(mentions.bodyMarkdown).toContain('médiateur');
    expect(mentions.bodyMarkdown).not.toContain('Ligites');
    expect(mentions.bodyMarkdown).not.toContain('ec.europa.eu/consumers/odr');
  });

  it('validates contact input (lowercased email, nullish orderRef, no CR/LF), escapes email HTML, sets replyTo, and enforces rate limit', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { mod, repository, emailSender } = createMemoryDeps({ emailShouldFail: false });

    const parsedValid = contactFormInputSchema.safeParse({
      name: 'Claire Dupont',
      email: '  Claire.Dupont@EXEMPLE.FR  ',
      subject: 'rgpd',
      orderReference: null,
      message: 'Je souhaite exercer mon droit RGPD.',
    });
    expect(parsedValid.success).toBe(true);
    if (parsedValid.success) {
      expect(parsedValid.data.email).toBe('claire.dupont@exemple.fr');
      expect(parsedValid.data.orderReference).toBeNull();
    }

    const crlfAttempt = contactFormInputSchema.safeParse({
      name: 'Claire\r\nBcc: evil@example.com',
      email: 'claire@exemple.fr',
      subject: 'autre',
      orderReference: 'REF\n123',
      message: 'Message valide suffisamment long.',
    });
    expect(crlfAttempt.success).toBe(false);

    // Invalid submission does not hit repository
    const invalid = await mod.submitContactRequest(
      {
        name: 'A',
        email: 'bad-email',
        subject: 'rgpd',
        message: 'court',
      },
      '2001:0db8:0001:0002::/64',
    );
    expect(invalid.ok).toBe(false);
    expect(repository.createContactRequest).not.toHaveBeenCalled();

    // Escapes HTML in email body and wires replyTo
    const xssPayload = {
      name: 'Marie <script>alert(1)</script>',
      email: 'MARIE.SECRET@EXEMPLE.FR',
      subject: 'rgpd',
      orderReference: 'PDC-<2027>',
      message: 'Bonjour <img src=x onerror=alert(1)> demande RGPD.',
    };
    const okRes = await mod.submitContactRequest(xssPayload, '2001:0db8:0001:0002::/64');
    expect(okRes.ok).toBe(true);
    const sentCall = (emailSender.send as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(sentCall.replyTo).toBe('marie.secret@exemple.fr');
    expect(sentCall.html).not.toContain('<script>');
    expect(sentCall.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(sentCall.html).toContain('&lt;img src=x onerror=alert(1)&gt;');

    // Remaining 4 calls succeed even if email delivery fails, with zero PII in logs
    (emailSender.send as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Resend down'));
    for (let i = 0; i < 4; i += 1) {
      const res = await mod.submitContactRequest(xssPayload, '2001:0db8:0001:0002::/64');
      expect(res.ok).toBe(true);
    }

    for (const call of warnSpy.mock.calls) {
      const serialized = call.join(' ');
      expect(serialized).not.toContain('marie.secret@exemple.fr');
      expect(serialized).not.toContain('Marie');
      expect(serialized).not.toContain('demande RGPD');
    }

    // 6th submission hits rate limit
    const limited = await mod.submitContactRequest(xssPayload, '2001:0db8:0001:0002::/64');
    expect(limited.ok).toBe(false);
    if (!limited.ok) {
      expect(limited.code).toBe('RATE_LIMITED');
    }
  });

  it('covers createPgEditorialRepository, createPgRateLimitStore (including window reset), seedDatabase, and createResendEmailSender', async () => {
    // 1. createPgEditorialRepository().findActiveBanners & findPageBySlug
    const sampleBanner = makeBannerRow();
    const samplePage: EditorialPageRow = {
      id: 'p-1',
      slug: 'faq',
      title: 'FAQ',
      subtitle: null,
      bodyMarkdown: '### Question ?',
      seoDescription: null,
      updatedAt: new Date(),
    };

    const orderByMock = vi.fn().mockResolvedValueOnce([sampleBanner]);
    const limitMock = vi.fn().mockResolvedValueOnce([samplePage]).mockResolvedValue([]);
    const whereMock = vi.fn(() => ({ orderBy: orderByMock, limit: limitMock }));
    const fromMock = vi.fn(() => ({ where: whereMock }));
    const selectMock = vi.fn(() => ({ from: fromMock }));

    // 2. createPgRateLimitStore() count & expired-window reset
    const returningMock = vi
      .fn()
      .mockResolvedValueOnce([{ count: 5, expiresAt: new Date('2026-11-27T12:15:00Z') }])
      .mockResolvedValueOnce([{ count: 6, expiresAt: new Date('2026-11-27T12:15:00Z') }])
      .mockResolvedValueOnce([{ count: 1, expiresAt: new Date('2026-11-27T12:35:00Z') }]);
    const onConflictDoUpdateMock = vi.fn<
      (arg?: { set: Record<string, unknown> }) => { returning: typeof returningMock }
    >(() => ({
      returning: returningMock,
    }));
    const onConflictDoNothingMock = vi.fn(() => ({
      returning: vi.fn().mockResolvedValue([{ id: 'seeded-id' }]),
    }));
    const valuesMock = vi.fn<
      (arg?: Record<string, unknown>) => {
        onConflictDoUpdate: typeof onConflictDoUpdateMock;
        onConflictDoNothing: typeof onConflictDoNothingMock;
      }
    >(() => ({
      onConflictDoUpdate: onConflictDoUpdateMock,
      onConflictDoNothing: onConflictDoNothingMock,
    }));
    const insertMock = vi.fn(() => ({ values: valuesMock }));

    vi.doMock('postgres', () => ({
      default: vi.fn(() => ({ end: vi.fn().mockResolvedValue(undefined) })),
    }));
    vi.doMock('drizzle-orm/postgres-js', () => ({
      drizzle: vi.fn(() => ({ select: selectMock, insert: insertMock })),
    }));

    const originalDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/test_db';

    try {
      const { createPgEditorialRepository, createPgRateLimitStore } = await import('@/infra/db');
      const repo = createPgEditorialRepository();
      await expect(repo.findActiveBanners(new Date('2026-11-27T12:00:00Z'))).resolves.toEqual([
        sampleBanner,
      ]);
      await expect(repo.findPageBySlug('faq')).resolves.toEqual(samplePage);
      await expect(repo.findPageBySlug('cgv')).resolves.toBeNull();

      const store = createPgRateLimitStore();
      const fifth = await store.consume({
        key: 'contact:203.0.113.10',
        limit: 5,
        windowSeconds: 900,
        now: new Date('2026-11-27T12:00:00Z'),
      });
      expect(fifth.allowed).toBe(true);
      expect(fifth.remaining).toBe(0);

      const sixth = await store.consume({
        key: 'contact:203.0.113.10',
        limit: 5,
        windowSeconds: 900,
        now: new Date('2026-11-27T12:05:00Z'),
      });
      expect(sixth.allowed).toBe(false);
      expect(sixth.count).toBe(6);

      const afterWindowExpiry = await store.consume({
        key: 'contact:203.0.113.10',
        limit: 5,
        windowSeconds: 900,
        now: new Date('2026-11-27T12:20:00Z'),
      });
      expect(afterWindowExpiry.allowed).toBe(true);
      expect(afterWindowExpiry.count).toBe(1);

      const { PgDialect } = await import('drizzle-orm/pg-core');
      const { is } = await import('drizzle-orm');
      const { SQL } = await import('drizzle-orm');
      const updateSetArg = onConflictDoUpdateMock.mock.calls[0]?.[0]?.set;
      expect(updateSetArg).toBeDefined();
      const countExpr = updateSetArg?.count;
      expect(is(countExpr, SQL)).toBe(true);
      const compiledCountSql = new PgDialect().sqlToQuery(countExpr as InstanceType<typeof SQL>);
      expect(compiledCountSql.sql).toContain('CASE WHEN');
      expect(compiledCountSql.sql).toContain('::timestamptz THEN 1 ELSE');
      expect(compiledCountSql.params).toContain('2026-11-27T12:00:00.000Z');

      // Verify seedDatabase inserts store_settings + all 5 editorial slugs + 2027 catalog
      valuesMock.mockClear();
      onConflictDoNothingMock.mockClear();
      const { seedDatabase } = await import('@/db/seed');
      await seedDatabase(process.env.DATABASE_URL);
      expect(onConflictDoNothingMock.mock.calls.length).toBeGreaterThanOrEqual(
        1 + EDITORIAL_PAGE_SLUGS.length,
      );
      const seededSlugs = valuesMock.mock.calls
        .map((call) => (call[0] as { slug?: string })?.slug)
        .filter(Boolean);
      expect(seededSlugs).toEqual(expect.arrayContaining([...EDITORIAL_PAGE_SLUGS]));
    } finally {
      if (originalDbUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDbUrl;
      }
    }

    // 3. createResendEmailSender active path: replyTo, unique tag names, sanitized tags, error throw
    const resendSendMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 're_123' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'Invalid API key' } });
    vi.doMock('resend', () => ({
      Resend: vi.fn(function MockResend() {
        return { emails: { send: resendSendMock } };
      }),
    }));

    const { createResendEmailSender } = await import('@/infra/resend');
    const sender = createResendEmailSender({ apiKey: 're_test_key', from: 'Test <no-reply@pdc.fr>' });
    const res = await sender.send({
      to: 'admin@pdc.fr',
      replyTo: 'client@exemple.fr',
      subject: 'Test',
      html: '<p>Hi</p>',
      text: 'Hi',
      tags: ['contact-request', '!!!'],
    });
    expect(res).toEqual({ messageId: 're_123' });
    expect(resendSendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        replyTo: 'client@exemple.fr',
        tags: [
          { name: 'category', value: 'contact-request' },
          { name: 'tag_1', value: '___' },
        ],
      }),
    );

    await expect(
      sender.send({
        to: 'admin@pdc.fr',
        subject: 'Fail',
        html: '<p>Fail</p>',
        text: 'Fail',
      }),
    ).rejects.toThrow('Resend email delivery failed');
  });

  it('seedDatabase inserts shippingZones and shippingRates when a zone exists without rates, and skips when rates exist', async () => {
    const { shippingZones, shippingRates } = await import('@/db/schema');
    let shippingZoneSelectIdx = 0;

    const selectMock = vi.fn(() => ({
      from: (table: unknown) => ({
        where: () => ({
          limit: async () => {
            if (table === shippingZones) {
              shippingZoneSelectIdx += 1;
              return [{ id: `zone-${shippingZoneSelectIdx}` }];
            }
            if (table === shippingRates) {
              // First zone already has rates; remaining 4 zones have 0 rates
              return shippingZoneSelectIdx === 1 ? [{ id: 'existing-rate' }] : [];
            }
            return [];
          },
        }),
      }),
    }));

    const insertedBatches: unknown[] = [];
    const insertMock = vi.fn((table: unknown) => ({
      values: (vals: unknown) => {
        if (table === shippingRates) {
          insertedBatches.push(vals);
        }
        return {
          onConflictDoNothing: () => ({
            returning: async () => [{ id: 'inserted-id' }],
          }),
        };
      },
    }));

    vi.doMock('postgres', () => ({
      default: vi.fn(() => ({ end: vi.fn().mockResolvedValue(undefined) })),
    }));
    vi.doMock('drizzle-orm/postgres-js', () => ({
      drizzle: vi.fn(() => ({ select: selectMock, insert: insertMock })),
    }));

    const { seedDatabase } = await import('@/db/seed');
    await seedDatabase('postgresql://postgres:postgres@127.0.0.1:5432/test_db');

    expect(shippingZoneSelectIdx).toBe(5);
    expect(insertedBatches).toHaveLength(4);
  });

  it('composes invitation details into the stored message and the notification email', async () => {
    const { mod, repository, emailSender } = createMemoryDeps({ emailShouldFail: false });
    const res = await mod.submitContactRequest(
      {
        name: 'Claire Dupont',
        email: 'claire@exemple.fr',
        subject: 'invitation',
        message: 'Nous souhaitons vous inviter.',
        eventName: 'Rencontre des femmes',
        eventDate: '2027-03-14',
        eventLocation: 'Lyon',
        eventAttendees: '120',
      },
      '2001:0db8:0009:0009::/64',
    );
    expect(res.ok).toBe(true);
    const lines = [
      'Nom de l’événement : Rencontre des femmes',
      'Date souhaitée : 2027-03-14',
      'Lieu : Lyon',
      'Nombre approximatif de participants : 120',
    ];
    const stored = (repository.createContactRequest as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    const sent = (emailSender.send as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    for (const line of lines) {
      expect(stored.message).toContain(line);
      expect(sent.text).toContain(line);
      expect(sent.html).toContain(line);
    }
  });
});
