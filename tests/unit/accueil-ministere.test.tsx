// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.doUnmock('@/lib/container');
  if (root) {
    await act(async () => root?.unmount());
    root = null;
  }
  host?.remove();
  host = null;
});

async function renderHome(heroSlides: unknown[] = []): Promise<HTMLDivElement> {
  vi.doMock('@/lib/container', () => ({
    getContainer: () => ({
      settings: { getStoreSettings: vi.fn().mockResolvedValue(DEFAULT_STORE_SETTINGS) },
      editorial: {
        getHomeShowcase: vi
          .fn()
          .mockResolvedValue({ announcement: null, heroSlides, collectionCards: [] }),
      },
    }),
  }));
  const { AccueilMinistere } = await import('@/components/storefront/accueil-ministere');
  const element = await AccueilMinistere();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root?.render(element));
  return host;
}

describe('AccueilMinistere', () => {
  it('renders the ministry fallback hero, quote, activities and shop link without banners', async () => {
    const el = await renderHome();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelector('[data-hero-variant="ministere"]')).not.toBeNull();
    expect(el.querySelector('a[href="/a-propos"]')?.textContent).toBe('À propos');
    expect(el.querySelectorAll('a[href="/boutique"]').length).toBeGreaterThanOrEqual(2);
    expect(el.querySelector('blockquote')?.textContent).toContain('Psaumes 68:11');
    expect(el.querySelectorAll('[data-activite]')).toHaveLength(3);
    expect(el.querySelectorAll('[data-activite] a')).toHaveLength(0);
    expect(el.querySelector('iframe, script')).toBeNull();
    expect(el.querySelector('[data-accueil-produits]')).toBeNull();
  });

  it('renders banners through BanniereHero when active', async () => {
    const el = await renderHome([
      {
        id: 'h1',
        placement: 'HERO',
        title: 'Conférence 2027',
        subtitle: null,
        ctaLabel: null,
        ctaHref: null,
        desktopImageUrl: null,
        mobileImageUrl: null,
        altText: '',
        isDecorative: true,
      },
    ]);
    expect(el.querySelector('[data-hero-carousel="true"] h1')?.textContent).toBe('Conférence 2027');
    expect(el.querySelectorAll('h1')).toHaveLength(1);
  });

  it('shows the YouTube link only for https URLs', async () => {
    vi.stubEnv('NEXT_PUBLIC_YOUTUBE_URL', 'https://www.youtube.com/@parfumduciel');
    const el = await renderHome();
    const link = el.querySelector('a[data-ministere-youtube="true"]');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(el.querySelector('iframe')).toBeNull();
  });

  it('accepts youtu.be', async () => {
    vi.stubEnv('NEXT_PUBLIC_YOUTUBE_URL', 'https://youtu.be/abc');
    const el = await renderHome();
    expect(el.querySelector('a[data-ministere-youtube="true"]')).not.toBeNull();
  });

  it.each(['', 'https://example.com/chaine', 'https://user:pw@www.youtube.com/x', 'http://youtube.com/x', 'javascript:alert(1)', 'pas une url'])(
    'ignores invalid YouTube URL %j',
    async (value) => {
      vi.stubEnv('NEXT_PUBLIC_YOUTUBE_URL', value);
      const el = await renderHome();
      expect(el.querySelector('a[data-ministere-youtube="true"]')).toBeNull();
    },
  );
});
