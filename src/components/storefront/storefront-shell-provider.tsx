'use client';

import * as React from 'react';

interface StorefrontShellContextValue {
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  openCart: () => void;
  closeCart: () => void;
  isMenuOpen: boolean;
  setIsMenuOpen: (open: boolean) => void;
  openMenu: () => void;
  closeMenu: () => void;
}

const StorefrontShellContext = React.createContext<StorefrontShellContextValue | null>(null);

export function StorefrontShellProvider({ children }: { children: React.ReactNode }) {
  const [isCartOpen, setIsCartOpenState] = React.useState(false);
  const [isMenuOpen, setIsMenuOpenState] = React.useState(false);

  const setIsCartOpen = React.useCallback((open: boolean) => {
    if (open) {
      setIsMenuOpenState(false);
    }
    setIsCartOpenState(open);
  }, []);

  const setIsMenuOpen = React.useCallback((open: boolean) => {
    if (open) {
      setIsCartOpenState(false);
    }
    setIsMenuOpenState(open);
  }, []);

  const openCart = React.useCallback(() => setIsCartOpen(true), [setIsCartOpen]);
  const closeCart = React.useCallback(() => setIsCartOpen(false), [setIsCartOpen]);
  const openMenu = React.useCallback(() => setIsMenuOpen(true), [setIsMenuOpen]);
  const closeMenu = React.useCallback(() => setIsMenuOpen(false), [setIsMenuOpen]);

  const value = React.useMemo(
    () => ({
      isCartOpen,
      setIsCartOpen,
      openCart,
      closeCart,
      isMenuOpen,
      setIsMenuOpen,
      openMenu,
      closeMenu,
    }),
    [isCartOpen, setIsCartOpen, openCart, closeCart, isMenuOpen, setIsMenuOpen, openMenu, closeMenu],
  );

  return (
    <StorefrontShellContext.Provider value={value}>
      {children}
    </StorefrontShellContext.Provider>
  );
}

export function useStorefrontShell(): StorefrontShellContextValue {
  const ctx = React.useContext(StorefrontShellContext);
  if (!ctx) {
    throw new Error('useStorefrontShell must be used inside StorefrontShellProvider');
  }
  return ctx;
}
