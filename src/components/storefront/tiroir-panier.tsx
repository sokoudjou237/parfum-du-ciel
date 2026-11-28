'use client';

import * as React from 'react';
import Link from 'next/link';
import { Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatEuroCents } from '@/lib/format';
import type { StoreSettings } from '@/modules/settings';
import { useStorefrontShell } from './storefront-shell-provider';

const vatRateFormatter = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatVatPercent(vatRateBps: number): string {
  return `${vatRateFormatter.format(vatRateBps / 100)} %`;
}

export function TiroirPanier({ storeSettings }: { storeSettings: StoreSettings }) {
  const {
    isCartOpen,
    setIsCartOpen,
    closeCart,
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
    updateItemQuantity,
    removeItem,
    applyPromoCode,
    removePromoCode,
    retryRecalculate,
  } = useStorefrontShell();

  const emptyCtaRef = React.useRef<HTMLAnchorElement | null>(null);
  const drawerTitleRef = React.useRef<HTMLHeadingElement | null>(null);
  const lineFocusRefs = React.useRef<Map<string, HTMLAnchorElement>>(new Map());
  const pendingFocusRemovalIndexRef = React.useRef<number | null>(null);
  const [failedImageUrls, setFailedImageUrls] = React.useState<Record<string, boolean>>({});

  const lines = React.useMemo(() => cart?.items ?? [], [cart]);
  const hasStoredItems = storedCart.items.length > 0;
  const isEmpty = lines.length === 0 && !hasStoredItems;

  React.useEffect(() => {
    if (!isCartOpen || pendingFocusRemovalIndexRef.current === null) {
      return;
    }

    const removedIndex = pendingFocusRemovalIndexRef.current;
    pendingFocusRemovalIndexRef.current = null;

    if (lines.length > 0) {
      const targetIndex = Math.min(removedIndex, lines.length - 1);
      const targetLine = lines[targetIndex];
      const targetEl = targetLine ? lineFocusRefs.current.get(targetLine.productId) : null;
      if (targetEl && targetEl.isConnected) {
        targetEl.focus();
        return;
      }
    }

    if (emptyCtaRef.current && emptyCtaRef.current.isConnected) {
      emptyCtaRef.current.focus();
      return;
    }

    drawerTitleRef.current?.focus();
  }, [isCartOpen, lines]);

  const handleRemoveWithFocus = (productId: string, index: number) => {
    pendingFocusRemovalIndexRef.current = index;
    void removeItem(productId);
  };

  const handleDecrementWithFocus = (
    productId: string,
    currentQuantity: number,
    index: number,
  ) => {
    if (currentQuantity <= 1) {
      pendingFocusRemovalIndexRef.current = index;
    }
    void updateItemQuantity(productId, currentQuantity - 1);
  };

  const handlePromoSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPromoSubmitting) {
      return;
    }
    void applyPromoCode(promoInput);
  };

  const vatMention = cart?.vatMention ?? storeSettings.vatMention;

  return (
    <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
      <SheetContent
        id="storefront-cart-drawer"
        side="right"
        closeLabel="Fermer le tiroir panier"
      >
        <SheetHeader>
          <div className="flex items-center gap-2.5">
            <SheetTitle ref={drawerTitleRef} tabIndex={-1}>
              Votre panier
            </SheetTitle>
            <Badge
              variant="blush"
              data-cart-drawer-count="true"
              className="tabular-nums"
            >
              {totalItemCount}
            </Badge>
          </div>
          <SheetDescription>
            Consultez vos articles avant le passage en caisse.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
          <p className="rounded-[8px] border border-[#E4E2DD] bg-[#FAF9F7] px-3.5 py-2.5 text-xs leading-relaxed text-[#52525B]">
            L&apos;ajout au panier ne réserve pas le stock ; vos articles seront réservés au moment du paiement.
          </p>

          <p
            aria-live="polite"
            data-cart-stock-notice="true"
            className={
              stockLimitNotice
                ? 'rounded-[8px] border border-[#E4E2DD] bg-[#FAF9F7] px-3.5 py-2 text-xs leading-relaxed text-[#18181B]'
                : 'sr-only'
            }
          >
            {stockLimitNotice ?? ''}
          </p>

          {cartNetworkError ? (
            <div
              role="alert"
              data-cart-network-error="true"
              className="space-y-2 rounded-[8px] border border-[#B91C1C]/40 bg-[#FFFFFF] px-3.5 py-3 text-xs text-[#B91C1C]"
            >
              <p className="font-medium leading-relaxed">{cartNetworkError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void retryRecalculate()}
                className="rounded-full"
              >
                Réessayer
              </Button>
            </div>
          ) : null}

          {isEmpty ? (
            <div
              data-cart-empty-state="true"
              className="flex flex-1 flex-col items-center justify-center rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] px-5 py-10 text-center"
            >
              <span
                aria-hidden="true"
                className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#EBD5DA] bg-[#FBF0F2] text-[#6B3541]"
              >
                <ShoppingBag className="h-5 w-5" strokeWidth={1.5} />
              </span>
              <p className="font-serif text-lg font-semibold text-[#18181B]">
                Votre panier est encore vide
              </p>
              <p className="mt-2 max-w-[28ch] text-sm text-[#52525B]">
                Découvrez nos agendas et calendriers 2027 illustrés à la main.
              </p>
            </div>
          ) : lines.length === 0 && isCartLoading ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] px-5 py-10 text-center text-sm text-[#52525B]">
              Actualisation de votre panier en cours…
            </div>
          ) : lines.length === 0 && hasStoredItems ? (
            <div
              data-cart-unhydrated-fallback="true"
              className="flex flex-1 flex-col items-center justify-center gap-3 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] px-5 py-10 text-center"
            >
              <p className="text-sm text-[#52525B]">
                Votre panier comporte des articles enregistrés localement. Actualisez pour afficher le détail à jour.
              </p>
              {promoError ? (
                <p
                  role="alert"
                  data-cart-promo-error="true"
                  className="text-xs font-medium leading-relaxed text-[#B91C1C]"
                >
                  {promoError}
                </p>
              ) : null}
              {!cartNetworkError ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void retryRecalculate()}
                  className="rounded-full"
                >
                  Réessayer
                </Button>
              ) : null}
            </div>
          ) : lines.length > 0 && cart ? (
            <>
              {cart.hasPreorderItems ? (
                <div
                  data-cart-preorder-notice="true"
                  className="space-y-1 rounded-[10px] border border-[#E5D3A1] bg-[#FAF3E1] px-3.5 py-3 text-xs leading-relaxed text-[#6E4F0E]"
                >
                  <p className="font-bold">
                    {cart.isMixedPreorderCart
                      ? 'Précommande & expédition consolidée'
                      : 'Article en précommande'}
                  </p>
                  {cart.consolidatedShipWindow ? (
                    <p
                      data-cart-consolidated-ship-window="true"
                      className="font-semibold"
                    >
                      {cart.isMixedPreorderCart
                        ? `Expédition groupée prévue : ${cart.consolidatedShipWindow}`
                        : `Expédition prévue : ${cart.consolidatedShipWindow}`}
                    </p>
                  ) : null}
                  {cart.preorderShipWindows
                    .filter((win) => win !== cart.consolidatedShipWindow)
                    .map((win) => (
                      <p key={win} className="font-medium">
                        Fenêtre incluse dans l’envoi groupé : {win}
                      </p>
                    ))}
                  {cart.isMixedPreorderCart ? (
                    <p>
                      Votre panier associe des créations en stock et en précommande : l’expédition sera consolidée en un seul envoi dès disponibilité de l’ensemble de la commande.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <ul
                aria-label="Articles dans votre panier"
                data-cart-items-list="true"
                className="space-y-3"
              >
                {lines.map((item, index) => {
                  const hasLineDiscount =
                    item.lineAutoDiscountCents + item.linePromoDiscountCents > 0;
                  const isAtMax = item.quantity >= item.availableForSale;

                  return (
                    <li
                      key={item.productId}
                      data-cart-line={item.slug}
                      className="rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-3"
                    >
                      <div className="flex gap-3">
                        <div className="h-16 w-12 shrink-0 overflow-hidden rounded-[6px] border border-[#E4E2DD] bg-[#FAF9F7]">
                          {item.primaryImageUrl && !failedImageUrls[item.primaryImageUrl] ? (
                            <img
                              src={item.primaryImageUrl}
                              alt=""
                              aria-hidden="true"
                              onError={() =>
                                setFailedImageUrls((prev) => ({
                                  ...prev,
                                  [item.primaryImageUrl!]: true,
                                }))
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="flex h-full w-full items-center justify-center text-xs text-[#52525B]"
                            >
                              PDC
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <Link
                            ref={(el) => {
                              if (el) {
                                lineFocusRefs.current.set(item.productId, el);
                              } else {
                                lineFocusRefs.current.delete(item.productId);
                              }
                            }}
                            href={`/produits/${item.slug}`}
                            onClick={closeCart}
                            className="focus-ring-light inline-flex min-h-[44px] w-full items-center rounded-[4px] font-serif text-sm font-semibold leading-snug text-[#18181B] underline-offset-4 hover:underline"
                          >
                            {item.title}
                          </Link>

                          {item.saleMode === 'PREORDER' ? (
                            <p className="mt-0.5 inline-block rounded-[6px] bg-[#FAF3E1] px-2 py-0.5 text-xs font-bold text-[#6E4F0E]">
                              {item.shipWindow
                                ? `Précommande · ${item.shipWindow}`
                                : 'Précommande'}
                            </p>
                          ) : null}

                          <p className="mt-1 text-xs text-[#52525B] tabular-nums">
                            {formatEuroCents(item.unitPriceCents)} / unité
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E2DD] pt-2.5">
                        <div
                          role="group"
                          aria-label={`Quantité pour ${item.title}`}
                          className="inline-flex items-center rounded-full border border-[#71717A] bg-[#FFFFFF]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleDecrementWithFocus(item.productId, item.quantity, index)
                            }
                            aria-label={
                              item.quantity <= 1
                                ? `Retirer ${item.title} du panier`
                                : `Diminuer la quantité de ${item.title}`
                            }
                            className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-l-full text-[#18181B] transition-colors duration-200 hover:bg-[#FAF9F7]"
                          >
                            <Minus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                          </button>
                          <span
                            data-cart-line-qty={item.slug}
                            className="min-w-[32px] px-1 text-center text-xs font-semibold text-[#18181B] tabular-nums"
                          >
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void updateItemQuantity(item.productId, item.quantity + 1)
                            }
                            aria-label={`Augmenter la quantité de ${item.title}`}
                            aria-disabled={isAtMax ? 'true' : undefined}
                            className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-r-full text-[#18181B] transition-colors duration-200 hover:bg-[#FAF9F7] aria-[disabled=true]:cursor-not-allowed aria-[disabled=true]:text-[#52525B]"
                          >
                            <Plus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <div className="text-right tabular-nums">
                            {hasLineDiscount ? (
                              <>
                                <span className="block text-sm font-semibold text-[#18181B]">
                                  {formatEuroCents(item.lineTotalCents)}
                                </span>
                                <s className="block text-xs text-[#52525B]">
                                  {formatEuroCents(item.lineSubtotalCents)}
                                </s>
                              </>
                            ) : (
                              <span className="text-sm font-semibold text-[#18181B]">
                                {formatEuroCents(item.lineTotalCents)}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveWithFocus(item.productId, index)}
                            aria-label={`Supprimer ${item.title} du panier`}
                            className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[8px] px-2 text-xs font-semibold text-[#52525B] transition-colors duration-200 hover:bg-[#FAF9F7] hover:text-[#18181B]"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
                            <span className="sr-only">Supprimer</span>
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Promo code section */}
              <section
                aria-label="Code promotionnel"
                className="space-y-2 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-3"
              >
                <form onSubmit={handlePromoSubmit} className="space-y-2">
                  <label
                    htmlFor="cart-promo-code"
                    className="block text-xs font-semibold text-[#18181B]"
                  >
                    Code promotionnel
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="cart-promo-code"
                      type="text"
                      value={promoInput}
                      onChange={(event) => setPromoInput(event.target.value)}
                      placeholder="Ex. PARFUM10"
                      aria-invalid={promoError ? 'true' : undefined}
                      aria-describedby={promoError ? 'cart-promo-error' : undefined}
                      autoCapitalize="characters"
                      className="min-w-0 flex-1 uppercase"
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      aria-disabled={isPromoSubmitting ? 'true' : undefined}
                      onClick={(event) => {
                        if (isPromoSubmitting) {
                          event.preventDefault();
                        }
                      }}
                      className="shrink-0 rounded-[8px] px-4"
                    >
                      {isPromoSubmitting ? 'Vérification…' : 'Appliquer'}
                    </Button>
                  </div>
                </form>

                {promoError ? (
                  <p
                    id="cart-promo-error"
                    role="alert"
                    data-cart-promo-error="true"
                    className="text-xs font-medium leading-relaxed text-[#B91C1C]"
                  >
                    {promoError}
                  </p>
                ) : null}

                {cart.appliedPromo ? (
                  <div
                    data-cart-applied-promo={cart.appliedPromo.code ?? ''}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#EBD5DA] bg-[#FBF0F2] px-3 py-1.5 text-xs text-[#6B3541]"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Code {cart.appliedPromo.code} appliqué (−
                        {formatEuroCents(cart.appliedPromo.discountCents)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void removePromoCode()}
                      aria-label={`Retirer le code promo ${cart.appliedPromo.code ?? ''}`}
                      className="focus-ring-light inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 rounded-[6px] px-2 font-semibold text-[#6B3541] underline underline-offset-4 hover:text-[#18181B]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Retirer</span>
                    </button>
                  </div>
                ) : null}
              </section>
            </>
          ) : null}
        </div>

        <SheetFooter className="space-y-3 bg-[#FFFFFF]">
          {cart && lines.length > 0 ? (
            <div className="space-y-1.5 text-sm tabular-nums" data-cart-totals="true">
              <div className="flex items-center justify-between gap-2 text-[#52525B]">
                <span>Sous-total</span>
                <span data-cart-subtotal="true">{formatEuroCents(cart.subtotalCents)}</span>
              </div>

              {cart.appliedAutoCampaigns.map((campaign) => (
                <div
                  key={campaign.id}
                  data-cart-auto-discount={campaign.id}
                  className="flex items-center justify-between gap-2 text-xs text-[#6B3541]"
                >
                  <span>{campaign.name}</span>
                  <span>−{formatEuroCents(campaign.discountCents)}</span>
                </div>
              ))}

              {cart.appliedPromo ? (
                <div
                  data-cart-promo-discount="true"
                  className="flex items-center justify-between gap-2 text-xs font-medium text-[#6B3541]"
                >
                  <span>Code {cart.appliedPromo.code}</span>
                  <span>−{formatEuroCents(cart.appliedPromo.discountCents)}</span>
                </div>
              ) : null}

              {cart.vatEnabled ? (
                <>
                  <div className="flex items-center justify-between gap-2 border-t border-[#E4E2DD] pt-2 text-xs text-[#52525B]">
                    <span>Total HT</span>
                    <span data-cart-total-ht="true">{formatEuroCents(cart.totalHtCents)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#52525B]">
                    <span>TVA ({formatVatPercent(cart.vatRateBps)})</span>
                    <span data-cart-vat="true">{formatEuroCents(cart.vatCents)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-base font-semibold text-[#18181B]">
                    <span>Total TTC</span>
                    <span data-cart-total-ttc="true">{formatEuroCents(cart.totalTtcCents)}</span>
                  </div>
                </>
              ) : (
                <div className="border-t border-[#E4E2DD] pt-2">
                  <div className="flex items-baseline justify-between gap-2 text-base font-semibold text-[#18181B]">
                    <span>Total net à payer</span>
                    <span data-cart-total-ttc="true">{formatEuroCents(cart.totalTtcCents)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#52525B]">
                    ({vatMention})
                  </p>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#52525B]">{vatMention}</p>
          )}

          <div className="rounded-[8px] border border-[#EBD5DA] bg-[#FBF0F2] px-3.5 py-2.5 text-xs font-semibold text-[#6B3541]">
            {storeSettings.pickupSummary}
          </div>

          {lines.length > 0 ? (
            <Button asChild className="w-full rounded-full">
              <Link href="/commande" onClick={closeCart}>
                Passer la commande
              </Link>
            </Button>
          ) : (
            <Button asChild className="w-full rounded-full">
              <Link ref={emptyCtaRef} href="/collections/toutes" onClick={closeCart}>
                Découvrir la collection
              </Link>
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
