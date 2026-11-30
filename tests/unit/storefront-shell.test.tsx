// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

let mockPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: vi.fn() }),
}));

import { BarreNavigationMobileBasse } from '@/components/storefront/barre-navigation-mobile-basse';
import { BarreNavigationVitrine } from '@/components/storefront/barre-navigation-vitrine';
import {
  getToastViewportPositionClass,
  MAX_VISIBLE_TOASTS,
  MIN_INFO_TOAST_DURATION_MS,
  NotificationToastProvider,
  resolveToastDuration,
  useNotificationToast,
} from '@/components/storefront/notification-toast';
import { PiedDePage } from '@/components/storefront/pied-de-page';
import { StorefrontShellProvider } from '@/components/storefront/storefront-shell-provider';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  vi.useRealTimers();
  if (mountedRoot) {
    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
  }
  container?.remove();
  container = null;
  mockPathname = '/';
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

describe('notification-toast positioning, timing, hover/focus pause & cap', () => {
  it('anchors above mobile bottom bar on storefront and bottom-4 on /commande or /admin/*', () => {
    expect(getToastViewportPositionClass('/')).toContain('bottom-20');
    expect(getToastViewportPositionClass('/collections/toutes')).toContain('bottom-20');
    expect(getToastViewportPositionClass('/commande')).toContain('bottom-4');
    expect(getToastViewportPositionClass('/admin')).toContain('bottom-4');
    expect(getToastViewportPositionClass('/admin/produits')).toContain('bottom-4');
  });

  it('keeps info toast >= 6000ms and persists forever on error or action', () => {
    expect(resolveToastDuration({ variant: 'default' })).toBeGreaterThanOrEqual(
      MIN_INFO_TOAST_DURATION_MS,
    );
    expect(resolveToastDuration({ variant: 'destructive' })).toBe(Number.POSITIVE_INFINITY);
    expect(
      resolveToastDuration({
        variant: 'default',
        action: { label: 'Réessayer', onClick: () => {} },
      }),
    ).toBe(Number.POSITIVE_INFINITY);
  });

  it('renders info/error toasts with proper ARIA, pauses on hover/focus independently, and caps stack', async () => {
    vi.useFakeTimers();

    let api!: ReturnType<typeof useNotificationToast>;
    function Harness() {
      api = useNotificationToast();
      return null;
    }

    const rootEl = await renderIntoDom(
      React.createElement(
        NotificationToastProvider,
        null,
        React.createElement(Harness),
      ),
    );

    // Trigger info toast and verify hover + focus pause isolation
    await act(async () => {
      api.notify({ title: 'Panier actualisé', description: 'Code appliqué' });
    });

    const infoToast = rootEl.querySelector('[role="status"]');
    expect(infoToast).not.toBeNull();
    expect(infoToast?.getAttribute('aria-live')).toBe('polite');

    const closeBtn = infoToast?.querySelector('button[aria-label="Fermer la notification"]') as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();

    // Hover and focus inside, then mouseout -> focus still keeps timer paused
    await act(async () => {
      infoToast?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      closeBtn.focus();
    });
    await act(async () => {
      infoToast?.dispatchEvent(
        new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
      );
    });
    await act(async () => {
      vi.advanceTimersByTime(MIN_INFO_TOAST_DURATION_MS + 1000);
    });
    expect(rootEl.querySelector('[role="status"]')).not.toBeNull();

    // Blur leaving toast -> timer resumes and auto-dismisses after duration
    await act(async () => {
      closeBtn.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }),
      );
    });
    await act(async () => {
      vi.advanceTimersByTime(MIN_INFO_TOAST_DURATION_MS);
    });
    expect(rootEl.querySelector('[role="status"]')).toBeNull();

    // Destructive toast persists indefinitely and closes via close button
    await act(async () => {
      api.notify({ title: 'Erreur réseau', variant: 'destructive' });
      vi.advanceTimersByTime(60_000);
    });
    const errorToast = rootEl.querySelector('[role="alert"]');
    expect(errorToast).not.toBeNull();
    expect(errorToast?.getAttribute('aria-live')).toBe('assertive');

    await act(async () => {
      (errorToast?.querySelector('button[aria-label="Fermer la notification"]') as HTMLButtonElement).click();
    });
    expect(rootEl.querySelector('[role="alert"]')).toBeNull();

    // Stack capped at MAX_VISIBLE_TOASTS
    await act(async () => {
      for (let i = 1; i <= 5; i += 1) {
        api.notify({ title: `Toast ${i}` });
      }
    });
    const visibleToasts = rootEl.querySelectorAll('[role="status"]');
    expect(visibleToasts.length).toBe(MAX_VISIBLE_TOASTS);
    expect(rootEl.textContent).not.toContain('Toast 1');
    expect(rootEl.textContent).toContain('Toast 5');
  });
});

describe('barre-navigation-mobile-basse & Instagram URL guard', () => {
  it('renders 5 tabs on / with aria-current="page" on Accueil and aria-controls on triggers', async () => {
    mockPathname = '/';
    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        null,
        React.createElement(BarreNavigationMobileBasse),
      ),
    );

    const nav = rootEl.querySelector('nav[aria-label="Navigation rapide mobile"]');
    expect(nav).not.toBeNull();

    const linksAndButtons = nav?.querySelectorAll('a, button');
    expect(linksAndButtons?.length).toBe(5);

    const homeLink = nav?.querySelector('a[href="/"]');
    expect(homeLink?.getAttribute('aria-current')).toBe('page');
    const shopLink = nav?.querySelector('a[href="/boutique"]');
    expect(shopLink?.textContent).toContain('Boutique');
    expect(shopLink?.getAttribute('aria-current')).toBeNull();
    expect(nav?.querySelector('a[href="/suivi"]')?.textContent).toContain('Suivi');

    const cartBtn = nav?.querySelector('button[aria-label*="Panier"]');
    const menuBtn = nav?.querySelector('button[aria-label="Menu principal"]');
    expect(cartBtn?.getAttribute('aria-controls')).toBe('storefront-cart-drawer');
    expect(menuBtn?.getAttribute('aria-controls')).toBe('mobile-storefront-menu');
  });

  it('is omitted on /commande and /admin/*', async () => {
    for (const route of ['/commande', '/commande/reprise/abc', '/admin', '/admin/produits']) {
      mockPathname = route;
      const rootEl = await renderIntoDom(
        React.createElement(
          StorefrontShellProvider,
          null,
          React.createElement(BarreNavigationMobileBasse),
        ),
      );
      expect(rootEl.firstChild).toBeNull();
      await act(async () => {
        mountedRoot?.unmount();
      });
      mountedRoot = null;
      container?.remove();
      container = null;
    }
  });

  it('marks Boutique active on /boutique, /collections/* and /produits/*', async () => {
    for (const route of ['/boutique', '/collections/toutes', '/produits/x']) {
      mockPathname = route;
      const rootEl = await renderIntoDom(
        React.createElement(
          StorefrontShellProvider,
          null,
          React.createElement(BarreNavigationMobileBasse),
        ),
      );
      const nav = rootEl.querySelector('nav[aria-label="Navigation rapide mobile"]');
      expect(nav?.querySelector('a[href="/boutique"]')?.getAttribute('aria-current')).toBe('page');
      expect(nav?.querySelector('a[href="/"]')?.getAttribute('aria-current')).toBeNull();
      await act(async () => {
        mountedRoot?.unmount();
      });
      mountedRoot = null;
      container?.remove();
      container = null;
    }
  });

  it('exposes only visible sections in header and footer, never hidden ones', async () => {
    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        null,
        React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
        React.createElement(PiedDePage, { storeSettings: DEFAULT_STORE_SETTINGS }),
      ),
    );
    const desktopNav = rootEl.querySelector('nav[aria-label="Navigation principale"]');
    expect(Array.from(desktopNav?.querySelectorAll('a') ?? []).map((a) => a.textContent)).toEqual([
      'Accueil',
      'À propos',
      'Boutique',
      'Nous contacter',
    ]);
    expect(desktopNav?.querySelector('a[href="/boutique"]')).not.toBeNull();
    expect(rootEl.querySelector('header a[href="/suivi"]')?.textContent).toBe('Suivi commande');
    for (const hidden of ['/enseignements', '/devant-le-trone', '/formations', '/actualites', '/nous-soutenir']) {
      expect(rootEl.querySelector(`a[href="${hidden}"]`)).toBeNull();
    }
    expect(rootEl.querySelector('footer a[href="/boutique"]')).not.toBeNull();

    const ministryColumn = Array.from(rootEl.querySelectorAll('footer h2'))
      .find((h) => h.textContent === 'Le ministère')?.parentElement;
    expect(ministryColumn?.querySelector('a[href="/a-propos"]')).not.toBeNull();
    expect(ministryColumn?.querySelector('a[href="/contact"]')).not.toBeNull();
    expect(ministryColumn?.querySelector('a[href="/boutique"]')).toBeNull();
    expect(rootEl.querySelector('footer a[href="/a-propos"]')).not.toBeNull();
    expect(rootEl.querySelector('footer a[href="/contact"]')).not.toBeNull();
  });

  it('mobile menu Rubriques lists only visible sections', async () => {
    const rootEl = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        null,
        React.createElement(BarreNavigationVitrine, { storeSettings: DEFAULT_STORE_SETTINGS }),
      ),
    );
    const menuBtn = rootEl.querySelector('button[aria-label="Ouvrir le menu"]') as HTMLButtonElement;
    await act(async () => {
      menuBtn.click();
    });
    const rubriques = document.querySelector('nav[aria-label="Rubriques du site"]');
    expect(rubriques).not.toBeNull();
    expect(Array.from(rubriques?.querySelectorAll('a') ?? []).map((a) => a.textContent)).toEqual([
      'Accueil',
      'À propos',
      'Boutique',
      'Nous contacter',
    ]);
    for (const hidden of ['/enseignements', '/devant-le-trone', '/formations', '/actualites', '/nous-soutenir']) {
      expect(rubriques?.querySelector(`a[href="${hidden}"]`)).toBeNull();
    }
  });

  it('renders Instagram link only when storeSettings.instagramUrl is a valid http(s) URL', async () => {
    const withInsta = {
      ...DEFAULT_STORE_SETTINGS,
      instagramUrl: 'https://instagram.com/parfumduciel',
    };
    const rootValid = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        null,
        React.createElement(PiedDePage, { storeSettings: withInsta }),
        React.createElement(BarreNavigationVitrine, { storeSettings: withInsta }),
      ),
    );
    const instaLinks = rootValid.querySelectorAll('a[href="https://instagram.com/parfumduciel"]');
    expect(instaLinks.length).toBeGreaterThanOrEqual(1);

    await act(async () => {
      mountedRoot?.unmount();
    });
    mountedRoot = null;
    container?.remove();
    container = null;

    const unsafeInsta = {
      ...DEFAULT_STORE_SETTINGS,
      instagramUrl: 'javascript:alert(1)',
    };
    const rootUnsafe = await renderIntoDom(
      React.createElement(
        StorefrontShellProvider,
        null,
        React.createElement(PiedDePage, { storeSettings: unsafeInsta }),
      ),
    );
    expect(rootUnsafe.querySelectorAll('a[href^="javascript:"]').length).toBe(0);
    expect(rootUnsafe.textContent).not.toContain('Instagram');
  });
});
