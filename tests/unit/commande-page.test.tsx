import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STORE_SETTINGS } from '@/modules/settings';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.doUnmock('@/lib/container');
  vi.doUnmock('@/components/checkout/tunnel-checkout');
  vi.doUnmock('@/app/(checkout)/commande/actions');
});

async function render(): Promise<{ props: Record<string, unknown> }> {
  vi.doMock('@/lib/container', () => ({
    getContainer: () => ({
      settings: { getStoreSettings: vi.fn().mockResolvedValue(DEFAULT_STORE_SETTINGS) },
    }),
  }));
  vi.doMock('@/components/checkout/tunnel-checkout', () => ({ TunnelCheckout: () => null }));
  vi.doMock('@/app/(checkout)/commande/actions', () => ({
    quoteCheckoutShippingAction: vi.fn(),
    recalculateCheckoutCartAction: vi.fn(),
  }));
  const mod = await import('@/app/(checkout)/commande/page');
  const element = (await mod.default()) as { props: Record<string, unknown> };
  return { props: element.props };
}

describe('CommandePage', () => {
  it('transmet la clé publiable Stripe lue à l\'exécution', async () => {
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', ' pk_test_runtime ');
    expect((await render()).props.stripePublishableKey).toBe('pk_test_runtime');
  });

  it('transmet null sans clé', async () => {
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', '');
    expect((await render()).props.stripePublishableKey).toBeNull();
  });
});
