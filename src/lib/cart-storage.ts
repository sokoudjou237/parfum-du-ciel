export const CART_STORAGE_KEY = 'pdc_cart_v1';

export interface StoredCartItem {
  productId: string;
  quantity: number;
}

export interface StoredCartState {
  items: StoredCartItem[];
  promoCode: string | null;
}

const EMPTY_CART_STATE: StoredCartState = {
  items: [],
  promoCode: null,
};

/**
 * Parses raw JSON from `localStorage` (`pdc_cart_v1`), keeping strictly `{ productId, quantity }`
 * and optional normalized `promoCode` (AD-2: zero prices or stock cached locally).
 */
export function parseStoredCartJson(raw: string | null): StoredCartState {
  if (!raw) {
    return EMPTY_CART_STATE;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY_CART_STATE;
  }

  if (!parsed || typeof parsed !== 'object') {
    return EMPTY_CART_STATE;
  }

  const record = parsed as Record<string, unknown>;
  const rawItems = Array.isArray(record.items) ? record.items : [];
  const merged = new Map<string, number>();

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const item = entry as Record<string, unknown>;
    const productId = typeof item.productId === 'string' ? item.productId.trim() : '';
    const quantity =
      typeof item.quantity === 'number' && Number.isSafeInteger(item.quantity)
        ? Math.min(999, Math.trunc(item.quantity))
        : 0;

    if (productId.length === 0 || productId.length > 128 || quantity < 1) {
      continue;
    }
    merged.set(productId, Math.min(999, (merged.get(productId) ?? 0) + quantity));
  }

  const items: StoredCartItem[] = Array.from(merged.entries())
    .slice(0, 50)
    .map(([productId, quantity]) => ({ productId, quantity }));

  const rawPromo = typeof record.promoCode === 'string' ? record.promoCode.trim().toUpperCase() : '';
  const promoCode = rawPromo.length > 0 && rawPromo.length <= 64 ? rawPromo : null;

  return {
    items,
    promoCode: items.length > 0 ? promoCode : null,
  };
}

export function readStoredCart(): StoredCartState {
  if (typeof window === 'undefined') {
    return EMPTY_CART_STATE;
  }
  try {
    return parseStoredCartJson(window.localStorage.getItem(CART_STORAGE_KEY));
  } catch {
    return EMPTY_CART_STATE;
  }
}

export function writeStoredCart(state: StoredCartState): void {
  if (typeof window === 'undefined') {
    return;
  }
  const normalizedItems = state.items
    .map((item) => ({
      productId: typeof item.productId === 'string' ? item.productId.trim() : '',
      quantity: item.quantity,
    }))
    .filter(
      (item) =>
        item.productId.length > 0 &&
        item.productId.length <= 128 &&
        Number.isFinite(item.quantity) &&
        item.quantity >= 1,
    )
    .slice(0, 50)
    .map((item) => ({
      productId: item.productId,
      quantity: Math.min(999, Math.trunc(item.quantity)),
    }));

  const normalized: StoredCartState = {
    items: normalizedItems,
    promoCode:
      normalizedItems.length > 0 && state.promoCode?.trim()
        ? state.promoCode.trim().toUpperCase().slice(0, 64)
        : null,
  };

  try {
    if (normalized.items.length === 0) {
      window.localStorage.removeItem(CART_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-mode access errors
  }
}

export function clearStoredCart(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(CART_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
