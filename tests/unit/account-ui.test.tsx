// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const signOut = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock('@/lib/auth-client', () => ({ authClient: { signOut } }));

import { BoutonDeconnexion } from '@/components/account/bouton-deconnexion';

describe('BoutonDeconnexion', () => {
  let root: Root | null = null;
  let host: HTMLElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    push.mockReset();
    refresh.mockReset();
    signOut.mockReset();
  });

  async function clickSignOut() {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<BoutonDeconnexion />);
    });
    await act(async () => {
      host!.querySelector<HTMLButtonElement>('[data-account="signout"]')!.click();
    });
  }

  it('stays on the page with a calm error when sign-out returns an error', async () => {
    signOut.mockResolvedValue({ error: { status: 500 } });
    await clickSignOut();
    expect(push).not.toHaveBeenCalled();
    expect(host!.querySelector('[data-account="signout-error"]')!.textContent).toContain(
      'La déconnexion a échoué',
    );
    expect(host!.querySelector<HTMLButtonElement>('[data-account="signout"]')!.disabled).toBe(false);
  });

  it('stays on the page when sign-out throws', async () => {
    signOut.mockRejectedValue(new Error('network'));
    await clickSignOut();
    expect(push).not.toHaveBeenCalled();
    expect(host!.querySelector('[data-account="signout-error"]')!.textContent).not.toBe('');
  });

  it('redirects to /connexion only on success', async () => {
    signOut.mockResolvedValue({ data: { success: true }, error: null });
    await clickSignOut();
    expect(push).toHaveBeenCalledWith('/connexion');
  });
});
