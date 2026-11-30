import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getVisibleSections, SITE_SECTIONS, type SiteSection } from '@/lib/site-navigation';

describe('site-navigation', () => {
  it('declares the 9 sections in order', () => {
    expect(SITE_SECTIONS.map((s) => s.href)).toEqual([
      '/',
      '/a-propos',
      '/enseignements',
      '/devant-le-trone',
      '/formations',
      '/actualites',
      '/boutique',
      '/nous-soutenir',
      '/contact',
    ]);
  });

  it('exposes only Accueil, À propos, Boutique, Nous contacter by default', () => {
    expect(getVisibleSections().map((s) => s.label)).toEqual([
      'Accueil',
      'À propos',
      'Boutique',
      'Nous contacter',
    ]);
  });

  it('hides sections flagged visible: false and shows them when enabled', () => {
    const custom: SiteSection[] = SITE_SECTIONS.map((s) =>
      s.key === 'formations' ? { ...s, visible: true } : { ...s, visible: s.key === 'accueil' },
    );
    expect(getVisibleSections(custom).map((s) => s.key)).toEqual(['accueil', 'formations']);
  });

  it('only exposes visible sections that have an existing page under src/app', () => {
    const root = path.join(process.cwd(), 'src/app');
    const groups = ['(storefront)', '(storefront)/(pages-fixes)'];
    for (const section of getVisibleSections()) {
      const segment = section.href === '/' ? '' : section.href.slice(1);
      const found = groups.some((g) => existsSync(path.join(root, g, segment, 'page.tsx')));
      expect(found, `page.tsx manquant pour ${section.href}`).toBe(true);
    }
  });
});
