// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ContenuMarkdown } from '@/components/storefront/contenu-markdown';
import { parseStrictMarkdown } from '@/modules/editorial';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  if (mountedRoot) {
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
  }
  container?.remove();
  container = null;
});

async function renderIntoDom(element: React.ReactElement): Promise<HTMLDivElement> {
  const div = document.createElement('div');
  document.body.appendChild(div);
  container = div;
  mountedRoot = createRoot(div);
  await act(async () => {
    mountedRoot?.render(element);
  });
  return div;
}

describe('strict Markdown parser & React renderer', () => {
  it('escapes raw HTML tags as literal text, preserves inline formatting on stripped links, and handles uppercase HTTPS', async () => {
    const malicious = [
      '# Titre éditorial',
      '',
      '<script>alert(1)</script>',
      '',
      '<img src=x onerror=alert(1)>',
      '',
      'Lien dangereux : [**cliquez ici**](javascript:alert(1)) et [autre](data:text/html,xss).',
      '',
      'Lien sûr : [Demande RGPD](/contact?objet=rgpd), [Écrire](mailto:contact@parfumduciel.fr) et [Docs](HTTPS://example.com/wiki_(test)).',
      '',
      'Texte avec [crochet non fermé et ***gras italique***.',
    ].join('\n');

    const rootEl = await renderIntoDom(
      React.createElement(ContenuMarkdown, { markdown: malicious }),
    );

    // # heading renders as h2 so PageEditorialeShell keeps the sole h1
    expect(rootEl.querySelectorAll('h1')).toHaveLength(0);
    expect(rootEl.querySelector('h2')?.textContent).toBe('Titre éditorial');

    expect(rootEl.querySelector('script')).toBeNull();
    expect(rootEl.querySelector('img')).toBeNull();
    expect(rootEl.innerHTML).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(rootEl.innerHTML).toContain('&lt;img src=x onerror=alert(1)&gt;');

    const anchors = Array.from(rootEl.querySelectorAll('a'));
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual([
      '/contact?objet=rgpd',
      'mailto:contact@parfumduciel.fr',
      'HTTPS://example.com/wiki_(test)',
    ]);
    expect(anchors[2]?.getAttribute('target')).toBe('_blank');
    expect(anchors[2]?.getAttribute('rel')).toBe('noopener noreferrer');

    for (const anchor of anchors) {
      expect(anchor.className).toContain('underline');
    }
    expect(rootEl.querySelector('strong')?.textContent).toBe('cliquez ici');
    expect(rootEl.textContent).toContain('[crochet non fermé');
    expect(rootEl.querySelector('strong em')?.textContent).toBe('gras italique');
  });

  it('renders headings, multi-line lists, blockquotes, hr, strong and em cleanly', async () => {
    const markdown = [
      '## Sous-titre',
      '',
      'Texte avec **gras** et *italique*.',
      '',
      '- Élément un',
      '  suite de ligne',
      '- Élément deux',
      '',
      '1. Étape une',
      '   continuation',
      '2. Étape deux',
      '',
      '> Citation atelier',
      '',
      '---',
    ].join('\n');

    const ast = parseStrictMarkdown(markdown);
    expect(ast.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'blockquote',
      'hr',
    ]);

    const rootEl = await renderIntoDom(
      React.createElement(ContenuMarkdown, { markdown }),
    );

    expect(rootEl.querySelector('h2')?.textContent).toBe('Sous-titre');
    expect(rootEl.querySelector('strong')?.textContent).toBe('gras');
    expect(rootEl.querySelector('em')?.textContent).toBe('italique');
    const ulItems = rootEl.querySelectorAll('ul li');
    expect(ulItems).toHaveLength(2);
    expect(ulItems[0]?.textContent).toBe('Élément un suite de ligne');
    const olItems = rootEl.querySelectorAll('ol li');
    expect(olItems).toHaveLength(2);
    expect(olItems[0]?.textContent).toBe('Étape une continuation');
    expect(rootEl.querySelector('blockquote')?.textContent).toContain('Citation atelier');
    expect(rootEl.querySelector('hr')).not.toBeNull();
  });

  it('renders ### headings as accessible <details>/<summary> accordions without nested <a> inside <summary>', async () => {
    const faqMarkdown = [
      '## Livraison',
      '',
      '### Quels sont les délais [voir CGV](/cgv) ?',
      '',
      'Expédition sous 48 heures.',
      '',
      '### Comment retirer à Toulouse ?',
      '',
      'Retrait gratuit sur rendez-vous.',
    ].join('\n');

    const rootEl = await renderIntoDom(
      React.createElement(ContenuMarkdown, { markdown: faqMarkdown, variant: 'faq' }),
    );

    const detailsList = rootEl.querySelectorAll('details');
    expect(detailsList).toHaveLength(2);

    const summaries = Array.from(rootEl.querySelectorAll('summary'));
    expect(summaries.map((s) => s.textContent?.trim())).toEqual([
      'Quels sont les délais voir CGV ?',
      'Comment retirer à Toulouse ?',
    ]);
    for (const summary of summaries) {
      expect(summary.className).toContain('min-h-[44px]');
      expect(summary.className).toContain('[&::-webkit-details-marker]:hidden');
      expect(summary.querySelectorAll('a')).toHaveLength(0);
    }
  });
});
