'use client';

import * as React from 'react';
import type { ActionResult } from '@/lib/action-result';
import {
  readStoredCart,
  writeStoredCart,
  type StoredCartItem,
  type StoredCartState,
} from '@/lib/cart-storage';
import type { CartEvaluationResult } from '@/modules/pricing-shipping';

export type CartRecalculateAction = (
  payload: unknown,
) => Promise<ActionResult<CartEvaluationResult>>;

export type CartApplyPromoAction = (
  payload: unknown,
) => Promise<ActionResult<CartEvaluationResult>>;

export interface AddCartItemInput {
  productId: string;
  quantity?: number;
  maxAvailable?: number;
  title?: string;
}

interface StorefrontShellContextValue {
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  openCart: () => void;
  closeCart: () => void;
  isMenuOpen: boolean;
  setIsMenuOpen: (open: boolean) => void;
  openMenu: () => void;
  closeMenu: () => void;
  storedCart: StoredCartState;
  cart: CartEvaluationResult | null;
  totalItemCount: number;
  isCartLoading: boolean;
  cartNetworkError: string | null;
  stockLimitNotice: string | null;
  promoInput: string;
  setPromoInput: (value: string) => void;
  promoError: string | null;
  isPromoSubmitting: boolean;
  addItem: (input: AddCartItemInput) => Promise<void>;
  updateItemQuantity: (productId: string, nextQuantity: number) => Promise<void>;
  removeItem: (productId: string) => Promise<void>;
  applyPromoCode: (rawCode: string) => Promise<void>;
  removePromoCode: () => Promise<void>;
  retryRecalculate: () => Promise<void>;
}

const StorefrontShellContext = React.createContext<StorefrontShellContextValue | null>(null);

const EMPTY_STORED_CART: StoredCartState = { items: [], promoCode: null };

function mergeStoredItem(
  items: readonly StoredCartItem[],
  productId: string,
  nextQty: number,
): StoredCartItem[] {
  const existingIndex = items.findIndex((item) => item.productId === productId);
  if (existingIndex === -1) {
    return [...items, { productId, quantity: nextQty }];
  }
  return items.map((item, idx) =>
    idx === existingIndex ? { ...item, quantity: nextQty } : item,
  );
}

export function StorefrontShellProvider({
  children,
  recalculateAction,
  applyPromoAction,
}: {
  children?: React.ReactNode;
  recalculateAction?: CartRecalculateAction;
  applyPromoAction?: CartApplyPromoAction;
}) {
  const [isCartOpen, setIsCartOpenState] = React.useState(false);
  const [isMenuOpen, setIsMenuOpenState] = React.useState(false);

  const [storedCart, setStoredCart] = React.useState<StoredCartState>(EMPTY_STORED_CART);
  const storedCartRef = React.useRef<StoredCartState>(EMPTY_STORED_CART);

  const [cart, setCart] = React.useState<CartEvaluationResult | null>(null);
  const [isCartLoading, setIsCartLoading] = React.useState(false);
  const [cartNetworkError, setCartNetworkError] = React.useState<string | null>(null);
  const [stockLimitNotice, setStockLimitNotice] = React.useState<string | null>(null);
  const [promoInput, setPromoInput] = React.useState('');
  const [promoError, setPromoError] = React.useState<string | null>(null);
  const [isPromoSubmitting, setIsPromoSubmitting] = React.useState(false);

  const requestSeqRef = React.useRef(0);
  const promoSubmitLockRef = React.useRef(false);

  const commitStoredCart = React.useCallback((next: StoredCartState) => {
    storedCartRef.current = next;
    setStoredCart(next);
    writeStoredCart(next);
  }, []);

  const runRecalculate = React.useCallback(
    async (
      nextState: StoredCartState,
      options?: { preserveStockNotice?: boolean },
    ) => {
      const seq = ++requestSeqRef.current;

      if (nextState.items.length === 0) {
        commitStoredCart(EMPTY_STORED_CART);
        setCart(null);
        setCartNetworkError(null);
        setPromoError(null);
        setIsCartLoading(false);
        return;
      }

      if (!recalculateAction) {
        setIsCartLoading(false);
        return;
      }

      setIsCartLoading(true);
      setCartNetworkError(null);

      try {
        const result = await recalculateAction({
          items: nextState.items,
          promoCode: nextState.promoCode,
        });

        if (seq !== requestSeqRef.current) {
          return;
        }

        if (result.ok) {
          const evaluated = result.data;
          setCart(evaluated);
          setCartNetworkError(null);

          const syncedItems: StoredCartItem[] = evaluated.items.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
          }));
          const nextPromoCode = evaluated.appliedPromo?.code ?? null;

          commitStoredCart({
            items: syncedItems,
            promoCode: nextPromoCode,
          });

          if (evaluated.promoRejection) {
            setPromoError(evaluated.promoRejection.message);
            setPromoInput(evaluated.promoRejection.code);
          } else if (nextPromoCode) {
            setPromoError(null);
            setPromoInput(nextPromoCode);
          } else {
            setPromoError(null);
          }

          if (evaluated.notices.length > 0) {
            setStockLimitNotice(evaluated.notices.join(' '));
          } else if (!options?.preserveStockNotice) {
            setStockLimitNotice(null);
          }
        } else if (result.code === 'RATE_LIMITED') {
          setPromoError(result.message);
          const fallbackState: StoredCartState = {
            items: nextState.items,
            promoCode: null,
          };
          commitStoredCart(fallbackState);

          const fallbackResult = await recalculateAction({
            items: fallbackState.items,
            promoCode: null,
          });

          if (seq !== requestSeqRef.current) {
            return;
          }

          if (fallbackResult.ok) {
            const evaluated = fallbackResult.data;
            setCart(evaluated);
            setCartNetworkError(null);
            commitStoredCart({
              items: evaluated.items.map((line) => ({
                productId: line.productId,
                quantity: line.quantity,
              })),
              promoCode: null,
            });
            if (evaluated.notices.length > 0) {
              setStockLimitNotice(evaluated.notices.join(' '));
            } else if (!options?.preserveStockNotice) {
              setStockLimitNotice(null);
            }
          } else {
            setCartNetworkError(fallbackResult.message);
          }
        } else {
          setCartNetworkError(result.message);
        }
      } catch {
        if (seq !== requestSeqRef.current) {
          return;
        }
        setCartNetworkError(
          'Impossible d’actualiser le panier pour le moment. Vos articles restent conservés localement.',
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setIsCartLoading(false);
        }
      }
    },
    [commitStoredCart, recalculateAction],
  );

  // Hydrate persisted guest cart from localStorage (`pdc_cart_v1`) on mount
  React.useEffect(() => {
    let cancelled = false;
    const initial = readStoredCart();
    if (initial.items.length === 0) {
      return;
    }
    storedCartRef.current = initial;
    void Promise.resolve().then(() => {
      if (cancelled) {
        return;
      }
      setStoredCart(initial);
      if (initial.promoCode) {
        setPromoInput(initial.promoCode);
      }
      void runRecalculate(initial);
    });
    return () => {
      cancelled = true;
    };
  }, [runRecalculate]);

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

  const addItem = React.useCallback(
    async (input: AddCartItemInput) => {
      openCart();
      const productId = input.productId.trim();
      const rawQty = input.quantity ?? 1;
      if (!productId || productId.length > 128 || !Number.isFinite(rawQty)) {
        return;
      }

      const addedQty = Math.min(999, Math.max(1, Math.trunc(rawQty)));
      const current = storedCartRef.current;
      const existingQty =
        current.items.find((item) => item.productId === productId)?.quantity ?? 0;

      if (existingQty === 0 && current.items.length >= 50) {
        setStockLimitNotice('Votre panier est limité à 50 créations différentes.');
        return;
      }

      const rawTargetQty = Math.min(999, existingQty + addedQty);
      let targetQty = rawTargetQty;
      let clamped = false;

      if (typeof input.maxAvailable === 'number' && Number.isFinite(input.maxAvailable) && input.maxAvailable >= 0) {
        if (input.maxAvailable === 0) {
          setStockLimitNotice(
            input.title
              ? `« ${input.title} » n’est actuellement plus disponible.`
              : 'Cet article n’est actuellement plus disponible.',
          );
          return;
        }
        if (rawTargetQty > input.maxAvailable) {
          targetQty = Math.min(999, Math.trunc(input.maxAvailable));
          clamped = true;
          setStockLimitNotice(
            input.title
              ? `Quantité maximale disponible atteinte (${input.maxAvailable}) pour « ${input.title} ».`
              : `Quantité maximale disponible atteinte (${input.maxAvailable}).`,
          );
        } else {
          setStockLimitNotice(null);
        }
      } else {
        setStockLimitNotice(null);
      }

      const nextState: StoredCartState = {
        items: mergeStoredItem(current.items, productId, targetQty),
        promoCode: current.promoCode,
      };
      commitStoredCart(nextState);
      await runRecalculate(nextState, { preserveStockNotice: clamped });
    },
    [commitStoredCart, openCart, runRecalculate],
  );

  const removeItem = React.useCallback(
    async (productId: string) => {
      const current = storedCartRef.current;
      const nextItems = current.items.filter((item) => item.productId !== productId);
      const nextState: StoredCartState = {
        items: nextItems,
        promoCode: nextItems.length > 0 ? current.promoCode : null,
      };

      setStockLimitNotice(null);
      if (nextItems.length === 0) {
        setCart(null);
        setPromoInput('');
        setPromoError(null);
      }

      commitStoredCart(nextState);
      await runRecalculate(nextState);
    },
    [commitStoredCart, runRecalculate],
  );

  const updateItemQuantity = React.useCallback(
    async (productId: string, nextQuantity: number) => {
      if (!Number.isFinite(nextQuantity)) {
        return;
      }
      const safeQty = Math.min(999, Math.trunc(nextQuantity));
      if (safeQty <= 0) {
        await removeItem(productId);
        return;
      }

      const current = storedCartRef.current;
      const currentQty =
        current.items.find((item) => item.productId === productId)?.quantity ?? 0;
      if (safeQty === currentQty) {
        return;
      }

      const evaluatedLine = cart?.items.find((line) => line.productId === productId);
      let targetQty = safeQty;
      let clamped = false;

      if (evaluatedLine && safeQty > evaluatedLine.availableForSale) {
        setStockLimitNotice(
          `Quantité maximale disponible atteinte (${evaluatedLine.availableForSale}) pour « ${evaluatedLine.title} ».`,
        );
        if (currentQty >= evaluatedLine.availableForSale) {
          return;
        }
        targetQty = Math.min(999, Math.max(1, evaluatedLine.availableForSale));
        clamped = true;
      } else {
        setStockLimitNotice(null);
      }

      const nextState: StoredCartState = {
        items: mergeStoredItem(current.items, productId, targetQty),
        promoCode: current.promoCode,
      };
      commitStoredCart(nextState);
      await runRecalculate(nextState, { preserveStockNotice: clamped });
    },
    [cart, commitStoredCart, removeItem, runRecalculate],
  );

  const applyPromoCode = React.useCallback(
    async (rawCode: string) => {
      if (promoSubmitLockRef.current) {
        return;
      }
      setPromoInput(rawCode);
      const normalized = rawCode.trim().toUpperCase();

      if (!normalized) {
        setPromoError('Veuillez saisir un code promotionnel.');
        return;
      }

      const current = storedCartRef.current;
      if (current.items.length === 0) {
        setPromoError('Ajoutez au moins une création avant d’appliquer un code promo.');
        return;
      }

      if (!applyPromoAction) {
        return;
      }

      promoSubmitLockRef.current = true;
      const seq = ++requestSeqRef.current;
      setIsPromoSubmitting(true);
      setPromoError(null);

      try {
        const result = await applyPromoAction({
          items: current.items,
          promoCode: normalized,
        });

        if (seq !== requestSeqRef.current) {
          return;
        }

        if (result.ok) {
          const evaluated = result.data;
          setCart(evaluated);
          setCartNetworkError(null);
          setPromoError(null);
          const appliedCode = evaluated.appliedPromo?.code ?? null;
          setPromoInput(appliedCode ?? '');
          setStockLimitNotice(
            evaluated.notices.length > 0 ? evaluated.notices.join(' ') : null,
          );
          commitStoredCart({
            items: evaluated.items.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
            })),
            promoCode: appliedCode,
          });
        } else {
          setPromoError(result.message);
        }
      } catch {
        if (seq !== requestSeqRef.current) {
          return;
        }
        setPromoError(
          'Impossible de vérifier ce code promotionnel pour le moment. Vous pouvez réessayer.',
        );
      } finally {
        promoSubmitLockRef.current = false;
        setIsPromoSubmitting(false);
      }
    },
    [applyPromoAction, commitStoredCart],
  );

  const removePromoCode = React.useCallback(async () => {
    setPromoError(null);
    setPromoInput('');
    const current = storedCartRef.current;
    const nextState: StoredCartState = {
      items: current.items,
      promoCode: null,
    };
    commitStoredCart(nextState);
    await runRecalculate(nextState);
  }, [commitStoredCart, runRecalculate]);

  const retryRecalculate = React.useCallback(async () => {
    await runRecalculate(storedCartRef.current);
  }, [runRecalculate]);

  const totalItemCount = React.useMemo(
    () => storedCart.items.reduce((sum, item) => sum + item.quantity, 0),
    [storedCart.items],
  );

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
      storedCart,
      cart,
      totalItemCount,
      isCartLoading,
      cartNetworkError,
      stockLimitNotice,
      promoInput,
      setPromoInput,
      promoError,
      isPromoSubmitting,
      addItem,
      updateItemQuantity,
      removeItem,
      applyPromoCode,
      removePromoCode,
      retryRecalculate,
    }),
    [
      isCartOpen,
      setIsCartOpen,
      openCart,
      closeCart,
      isMenuOpen,
      setIsMenuOpen,
      openMenu,
      closeMenu,
      storedCart,
      cart,
      totalItemCount,
      isCartLoading,
      cartNetworkError,
      stockLimitNotice,
      promoInput,
      promoError,
      isPromoSubmitting,
      addItem,
      updateItemQuantity,
      removeItem,
      applyPromoCode,
      removePromoCode,
      retryRecalculate,
    ],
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
