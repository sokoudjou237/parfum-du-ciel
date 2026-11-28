'use client';

import * as React from 'react';
import { Info, MapPin, Truck } from 'lucide-react';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import { Input } from '@/components/ui/input';
import { formatEuroCents } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  CheckoutShippingQuote,
  ShippingOptionQuote,
} from '@/modules/pricing-shipping';

export interface CustomsNoticeCardProps {
  customsMode: ShippingOptionQuote['customsMode'];
  customsNotice: string | null;
}

export function CustomsNoticeCard({
  customsMode,
  customsNotice,
}: CustomsNoticeCardProps) {
  if (customsMode === 'NONE' || !customsNotice) {
    return null;
  }

  return (
    <div
      data-customs-notice="true"
      className="flex items-start gap-2.5 rounded-[12px] border border-[#E5D3A1] bg-[#FAF3E1] p-4 text-xs leading-relaxed text-[#6E4F0E]"
    >
      <Info
        className="mt-0.5 h-4 w-4 shrink-0"
        strokeWidth={1.6}
        aria-hidden="true"
      />
      <div className="space-y-1">
        <p className="font-bold">
          {customsMode === 'SURCHARGE_INCLUDED'
            ? 'Frais de dédouanement inclus'
            : 'Droits de douane et octroi de mer'}
        </p>
        <p>{customsNotice}</p>
      </div>
    </div>
  );
}

export interface SelecteurLivraisonProps {
  quote: CheckoutShippingQuote;
  pendingRateId?: string | null;
  isUpdating: boolean;
  formattedDeliveryAddress: string;
  relayPointName: string;
  relayPointError: string | null;
  relayPointInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectRate: (option: ShippingOptionQuote) => void;
  onChangeRelayPointName: (value: string) => void;
}

export function SelecteurLivraison({
  quote,
  pendingRateId = null,
  isUpdating,
  formattedDeliveryAddress,
  relayPointName,
  relayPointError,
  relayPointInputRef,
  onSelectRate,
  onChangeRelayPointName,
}: SelecteurLivraisonProps) {
  const selectedOption = quote.selectedOption;
  const activeRadioRateId = pendingRateId ?? selectedOption?.rateId ?? '';

  return (
    <div className="space-y-4">
      <div
        aria-live="polite"
        data-shipping-live-region="true"
        className={
          quote.unavailableNotices.length > 0
            ? 'space-y-1.5 rounded-[10px] border border-[#E4E2DD] bg-[#FAF9F7] px-3.5 py-3 text-xs leading-relaxed text-[#52525B]'
            : 'sr-only'
        }
      >
        {quote.unavailableNotices.map((notice) => (
          <p key={notice}>{notice}</p>
        ))}
        {selectedOption ? (
          <p className="sr-only">
            Mode sélectionné : {selectedOption.label},{' '}
            {formatEuroCents(selectedOption.shippingTotalCents)}. Total commande :{' '}
            {formatEuroCents(quote.totalTtcCents)}.
          </p>
        ) : null}
      </div>

      {quote.availableOptions.length === 0 ? (
        <div
          role="status"
          data-shipping-empty-options="true"
          className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4 text-sm leading-relaxed text-[#52525B]"
        >
          Aucune option d&apos;expédition n&apos;est disponible pour cette destination ou ce
          poids. Vous pouvez modifier votre adresse à l&apos;étape 1.
        </div>
      ) : (
        <RadioGroupPrimitive.Root
          value={activeRadioRateId}
          onValueChange={(nextRateId) => {
            const nextOption = quote.availableOptions.find(
              (opt) => opt.rateId === nextRateId,
            );
            if (nextOption) {
              onSelectRate(nextOption);
            }
          }}
          aria-label="Modes de livraison disponibles"
          aria-busy={isUpdating ? 'true' : undefined}
          data-selecteur-livraison="true"
          className="space-y-3"
        >
          {quote.availableOptions.map((option) => {
            const isSelected = activeRadioRateId === option.rateId;
            return (
              <RadioGroupPrimitive.Item
                key={option.rateId}
                value={option.rateId}
                data-shipping-option={option.zoneCode}
                data-carrier-method={option.carrierMethod}
                className={cn(
                  'focus-ring-light flex min-h-[44px] min-w-[44px] w-full cursor-pointer items-start justify-between gap-3 rounded-[12px] border-[1.5px] p-4 text-left transition-colors duration-200 ease-out',
                  isSelected
                    ? 'border-[#7E5E16] bg-[#FAF9F7]'
                    : 'border-[#71717A] bg-[#FFFFFF] hover:bg-[#FAF9F7]',
                )}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px]',
                      isSelected ? 'border-[#7E5E16]' : 'border-[#71717A]',
                    )}
                  >
                    <RadioGroupPrimitive.Indicator className="h-2.5 w-2.5 rounded-full bg-[#7E5E16]" />
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#18181B]">
                        {option.label}
                      </span>
                      {option.isFreeShipping &&
                      option.zoneCode !== 'LOCAL_TOULOUSE' ? (
                        <span className="rounded-full border border-[#EBD5DA] bg-[#FBF0F2] px-2 py-0.5 text-xs font-semibold text-[#6B3541]">
                          Franco de port
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-[#52525B]">
                      {option.estimatedDaysLabel}
                    </p>
                    {option.customsSurchargeCents > 0 ? (
                      <p className="text-xs font-medium text-[#6E4F0E]">
                        Inclut {formatEuroCents(option.customsSurchargeCents)} de
                        formalités douanières
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  {option.shippingTotalCents === 0 ? (
                    <span className="text-sm font-semibold text-[#18181B]">
                      0,00 €
                    </span>
                  ) : (
                    <div>
                      <span className="text-sm font-semibold text-[#18181B]">
                        {formatEuroCents(option.shippingTotalCents)}
                      </span>
                      {option.isFreeShipping &&
                      option.baseShippingCents > 0 ? (
                        <s className="block text-xs text-[#52525B]">
                          {formatEuroCents(option.baseShippingCents)}
                        </s>
                      ) : null}
                    </div>
                  )}
                </div>
              </RadioGroupPrimitive.Item>
            );
          })}
        </RadioGroupPrimitive.Root>
      )}

      {selectedOption?.zoneCode === 'LOCAL_TOULOUSE' ? (
        <div
          data-toulouse-pickup-details="true"
          className="space-y-1.5 rounded-[12px] border border-[#EBD5DA] bg-[#FBF0F2] p-4 text-xs leading-relaxed text-[#6B3541]"
        >
          <p className="flex items-center gap-1.5 font-semibold text-[#18181B]">
            <MapPin className="h-4 w-4 shrink-0 text-[#6B3541]" strokeWidth={1.6} aria-hidden="true" />
            <span>{selectedOption.pickupDistrict}</span>
          </p>
          <p>{selectedOption.pickupInstructions}</p>
        </div>
      ) : selectedOption ? (
        <div
          data-carrier-address-summary="true"
          className="space-y-3 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-4"
        >
          <div className="flex items-start gap-2.5 text-xs text-[#52525B]">
            <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#7E5E16]" strokeWidth={1.6} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-[#18181B]">
                Adresse de livraison transporteur
              </p>
              <p className="mt-0.5 break-words">{formattedDeliveryAddress}</p>
            </div>
          </div>

          {selectedOption.requiresRelayPoint ? (
            <div className="space-y-1.5 border-t border-[#E4E2DD] pt-3">
              <label
                htmlFor="checkout-relay-point"
                className="block text-xs font-semibold text-[#18181B]"
              >
                Point Relais souhaité *
              </label>
              <Input
                ref={relayPointInputRef}
                id="checkout-relay-point"
                data-relay-point-input="true"
                type="text"
                value={relayPointName}
                onChange={(event) => onChangeRelayPointName(event.target.value)}
                placeholder="Ex. Tabac Presse Saint-Cyprien, 12 rue de la République"
                aria-required="true"
                aria-invalid={relayPointError ? 'true' : undefined}
                aria-describedby={
                  relayPointError
                    ? 'checkout-relay-point-error'
                    : 'checkout-relay-point-help'
                }
              />
              <p
                id="checkout-relay-point-help"
                className="text-xs text-[#52525B]"
              >
                Indiquez le nom et la rue du Point Relais ou commerce de proximité
                de votre choix.
              </p>
              {relayPointError ? (
                <p
                  id="checkout-relay-point-error"
                  role="alert"
                  className="text-xs font-medium text-[#B91C1C]"
                >
                  {relayPointError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {selectedOption ? (
        <CustomsNoticeCard
          customsMode={selectedOption.customsMode}
          customsNotice={selectedOption.customsNotice}
        />
      ) : null}
    </div>
  );
}
