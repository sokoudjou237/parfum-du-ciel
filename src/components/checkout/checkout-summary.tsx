'use client';

import * as React from 'react';
import { ChevronDown, ChevronUp, Package } from 'lucide-react';
import {
  SHIPPING_FORMAT_LABELS,
  formatEuroCents,
  formatWeightGrams,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  CartEvaluationResult,
  CheckoutShippingQuote,
} from '@/modules/pricing-shipping';
import type { StoreSettings } from '@/modules/settings';

const vatRateFormatter = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatVatPercent(vatRateBps: number): string {
  return `${vatRateFormatter.format(vatRateBps / 100)} %`;
}

export interface CheckoutSummaryProps {
  cart: CartEvaluationResult;
  quote: CheckoutShippingQuote | null;
  storeSettings: StoreSettings;
}

export function CheckoutSummary({
  cart,
  quote,
  storeSettings,
}: CheckoutSummaryProps) {
  const [isMobileExpanded, setIsMobileExpanded] = React.useState(false);

  const selectedOption = quote?.selectedOption ?? null;
  const maxFormat =
    quote?.maxFormat ??
    (cart.items.some((line) => line.shippingFormat === 'GRAND_FORMAT')
      ? 'GRAND_FORMAT'
      : 'STANDARD');
  const totalWeightGrams = quote?.totalWeightGrams ?? cart.totalWeightGrams;

  const totalTtcCents = quote ? quote.totalTtcCents : cart.totalTtcCents;
  const totalHtCents = quote ? quote.totalHtCents : cart.totalHtCents;
  const vatCents = quote ? quote.vatCents : cart.vatCents;
  const vatEnabled = quote ? quote.vatEnabled : cart.vatEnabled;
  const vatRateBps = quote ? quote.vatRateBps : cart.vatRateBps;
  const vatMention =
    quote?.vatMention ?? cart.vatMention ?? storeSettings.vatMention;

  return (
    <aside
      aria-label="Récapitulatif de votre commande"
      data-checkout-summary="true"
      className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] lg:sticky lg:top-20"
    >
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setIsMobileExpanded((prev) => !prev)}
          aria-expanded={isMobileExpanded}
          aria-controls="checkout-summary-body"
          data-checkout-summary-toggle="true"
          className="focus-ring-light flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 rounded-[12px] px-4 py-3 text-left"
        >
          <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#18181B]">
            <Package className="h-4 w-4 shrink-0 text-[#7E5E16]" strokeWidth={1.6} aria-hidden="true" />
            <span className="truncate">
              Récapitulatif ({cart.totalQuantity}{' '}
              {cart.totalQuantity > 1 ? 'articles' : 'article'})
            </span>
            {isMobileExpanded ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-[#52525B]" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-[#52525B]" aria-hidden="true" />
            )}
          </span>
          <span
            data-checkout-summary-mobile-total="true"
            className="shrink-0 text-sm font-semibold text-[#18181B] tabular-nums"
          >
            {formatEuroCents(totalTtcCents)}
          </span>
        </button>
      </div>

      <div
        id="checkout-summary-body"
        className={cn(
          'space-y-4 px-4 pb-4 pt-2 lg:block lg:p-5',
          isMobileExpanded ? 'block border-t border-[#E4E2DD] pt-4' : 'hidden',
        )}
      >
        <div className="hidden items-center justify-between gap-2 lg:flex">
          <h2 className="font-serif text-lg font-semibold text-[#18181B]">
            Récapitulatif
          </h2>
          <span className="text-xs font-medium text-[#52525B] tabular-nums">
            {cart.totalQuantity} {cart.totalQuantity > 1 ? 'articles' : 'article'}
          </span>
        </div>

        <ul
          aria-label="Articles commandés"
          data-checkout-summary-items="true"
          className="space-y-3"
        >
          {cart.items.map((item) => (
            <li
              key={item.productId}
              className="flex items-start justify-between gap-3 rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-3"
            >
              <div className="flex min-w-0 flex-1 gap-3">
                <div className="h-14 w-11 shrink-0 overflow-hidden rounded-[6px] border border-[#E4E2DD] bg-[#FAF9F7]">
                  {item.primaryImageUrl ? (
                    <img
                      src={item.primaryImageUrl}
                      alt=""
                      aria-hidden="true"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex h-full w-full items-center justify-center text-xs font-semibold text-[#52525B]"
                    >
                      PDC
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="font-serif text-sm font-semibold leading-snug text-[#18181B]">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#52525B] tabular-nums">
                    Qté : {item.quantity} · {formatEuroCents(item.unitPriceCents)}
                  </p>
                  {item.saleMode === 'PREORDER' ? (
                    <p className="mt-1 inline-block rounded-[6px] bg-[#FAF3E1] px-2 py-0.5 text-xs font-bold text-[#6E4F0E]">
                      {item.shipWindow
                        ? `Précommande · ${item.shipWindow}`
                        : 'Précommande'}
                    </p>
                  ) : null}
                </div>
              </div>

              <span className="shrink-0 text-sm font-semibold text-[#18181B] tabular-nums">
                {formatEuroCents(item.lineTotalCents)}
              </span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] px-3 py-2 text-xs text-[#52525B]">
          <span>
            Poids estimé :{' '}
            <strong className="font-semibold text-[#18181B] tabular-nums">
              {formatWeightGrams(totalWeightGrams)}
            </strong>
          </span>
          <span>
            Format :{' '}
            <strong className="font-semibold text-[#18181B]">
              {SHIPPING_FORMAT_LABELS[maxFormat]}
            </strong>
          </span>
        </div>

        <dl className="space-y-2 border-t border-[#E4E2DD] pt-3 text-sm tabular-nums">
          <div className="flex items-center justify-between gap-2 text-[#52525B]">
            <dt>Sous-total articles</dt>
            <dd data-checkout-subtotal="true">
              {formatEuroCents(cart.subtotalCents)}
            </dd>
          </div>

          {cart.appliedAutoCampaigns.map((campaign) => (
            <div
              key={campaign.id}
              className="flex items-center justify-between gap-2 text-xs text-[#6B3541]"
            >
              <dt>{campaign.name}</dt>
              <dd>−{formatEuroCents(campaign.discountCents)}</dd>
            </div>
          ))}

          {cart.appliedPromo ? (
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#6B3541]">
              <dt>Code {cart.appliedPromo.code}</dt>
              <dd>−{formatEuroCents(cart.appliedPromo.discountCents)}</dd>
            </div>
          ) : null}

          <div className="flex items-start justify-between gap-2 text-[#52525B]">
            <dt className="min-w-0">
              <span>Livraison</span>
              {selectedOption ? (
                <span className="block text-xs text-[#52525B]">
                  {selectedOption.label}
                </span>
              ) : null}
            </dt>
            <dd data-checkout-shipping-cost="true" className="shrink-0 text-right">
              {selectedOption ? (
                selectedOption.effectiveCarrierCents === 0 ? (
                  <span className="font-semibold text-[#18181B]">
                    {selectedOption.isFreeShipping &&
                    selectedOption.zoneCode !== 'LOCAL_TOULOUSE'
                      ? '0,00 € (Franco)'
                      : '0,00 € (Offert)'}
                  </span>
                ) : (
                  formatEuroCents(selectedOption.effectiveCarrierCents)
                )
              ) : quote !== null ? (
                <span className="text-xs font-medium text-[#B91C1C]">
                  Indisponible
                </span>
              ) : (
                <span className="text-xs">À calculer à l&apos;étape 2</span>
              )}
            </dd>
          </div>

          {selectedOption && selectedOption.customsSurchargeCents > 0 ? (
            <div className="flex items-center justify-between gap-2 text-xs text-[#6E4F0E]">
              <dt>Formalités douanières incluses</dt>
              <dd data-checkout-customs-surcharge="true">
                {formatEuroCents(selectedOption.customsSurchargeCents)}
              </dd>
            </div>
          ) : null}

          {vatEnabled ? (
            <>
              <div className="flex items-center justify-between gap-2 border-t border-[#E4E2DD] pt-2 text-xs text-[#52525B]">
                <dt>Total HT</dt>
                <dd data-checkout-total-ht="true">
                  {formatEuroCents(totalHtCents)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-[#52525B]">
                <dt>TVA ({formatVatPercent(vatRateBps)})</dt>
                <dd data-checkout-vat="true">{formatEuroCents(vatCents)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2 pt-1 text-base font-semibold text-[#18181B]">
                <dt>Total TTC</dt>
                <dd data-checkout-total-ttc="true">
                  {formatEuroCents(totalTtcCents)}
                </dd>
              </div>
            </>
          ) : (
            <div className="border-t border-[#E4E2DD] pt-2">
              <div className="flex items-baseline justify-between gap-2 text-base font-semibold text-[#18181B]">
                <dt>Total net à payer</dt>
                <dd data-checkout-total-ttc="true">
                  {formatEuroCents(totalTtcCents)}
                </dd>
              </div>
              <p className="mt-1 text-xs text-[#52525B]">({vatMention})</p>
            </div>
          )}
        </dl>
      </div>
    </aside>
  );
}
