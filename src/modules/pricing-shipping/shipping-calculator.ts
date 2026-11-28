import type {
  ShippingCarrierMethod,
  ShippingFormat,
  ShippingRateRow,
  ShippingZoneCode,
} from '@/db/schema';
import type { StoreSettings } from '@/modules/settings';
import type {
  CartEvaluationResult,
  CheckoutShippingQuote,
  ShippingOptionQuote,
  ShippingZoneWithRatesRecord,
} from './schema';

const DEFAULT_DROM_COUNTRIES = new Set(['RE', 'GP', 'MQ', 'GF', 'YT']);
const DEFAULT_DROM_POSTAL_PREFIXES = ['971', '972', '973', '974', '975', '976'];
const DEFAULT_MAURICE_MADAGASCAR_COUNTRIES = new Set(['MU', 'MG']);

/**
 * Resolves the authoritative shipping zone code from destination country & postal code.
 * DROM (`RE`, `GP`, `MQ`, `GF`, `YT` and `FR` prefixes `971`–`976`) always take precedence
 * over `FR_METRO` and never fall back silently if `DROM_971_976` is disabled.
 */
export function resolveDestinationZoneCode(
  countryCode: string,
  postalCode: string,
  zones: readonly ShippingZoneWithRatesRecord[],
): ShippingZoneCode {
  const normalizedCountry = countryCode.trim().toUpperCase();
  const normalizedPostal = postalCode.trim().toUpperCase();

  const dromRecord = zones.find((entry) => entry.zone.code === 'DROM_971_976');
  const dromCountries =
    dromRecord && dromRecord.zone.countryCodes.length > 0
      ? new Set(dromRecord.zone.countryCodes.map((c) => c.trim().toUpperCase()))
      : DEFAULT_DROM_COUNTRIES;
  const rawDromPrefixes =
    dromRecord && dromRecord.zone.postalPrefixes.length > 0
      ? dromRecord.zone.postalPrefixes
          .map((p) => p.trim().toUpperCase())
          .filter(Boolean)
      : [];
  const dromPrefixes =
    rawDromPrefixes.length > 0 ? rawDromPrefixes : DEFAULT_DROM_POSTAL_PREFIXES;

  if (
    dromCountries.has(normalizedCountry) ||
    (normalizedCountry === 'FR' &&
      dromPrefixes.some((prefix) => normalizedPostal.startsWith(prefix)))
  ) {
    return 'DROM_971_976';
  }

  if (normalizedCountry === 'FR') {
    return 'FR_METRO';
  }

  const mmRecord = zones.find(
    (entry) => entry.zone.code === 'INTL_MAURICE_MADAGASCAR',
  );
  const mmCountries =
    mmRecord && mmRecord.zone.countryCodes.length > 0
      ? new Set(mmRecord.zone.countryCodes.map((c) => c.trim().toUpperCase()))
      : DEFAULT_MAURICE_MADAGASCAR_COUNTRIES;

  if (mmCountries.has(normalizedCountry)) {
    return 'INTL_MAURICE_MADAGASCAR';
  }

  return 'INTL_WORLD';
}

/**
 * Computes the maximal enveloping shipping format across evaluated cart lines
 * (`STANDARD < GRAND_FORMAT`).
 */
export function computeMaxShippingFormat(
  cart: Pick<CartEvaluationResult, 'items'>,
): ShippingFormat {
  return cart.items.some((line) => line.shippingFormat === 'GRAND_FORMAT')
    ? 'GRAND_FORMAT'
    : 'STANDARD';
}

function selectMatchingRatesForZone(
  zoneRecord: ShippingZoneWithRatesRecord,
  totalWeightGrams: number,
  maxFormat: ShippingFormat,
): { matchedRates: ShippingRateRow[]; hasMissingMethodBracket: boolean } {
  const activeRates = zoneRecord.rates
    .filter((rate) => rate.isActive)
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }
      if (a.priceCents !== b.priceCents) {
        return a.priceCents - b.priceCents;
      }
      return a.id.localeCompare(b.id);
    });

  const methodsInZone = new Set<ShippingCarrierMethod>(
    activeRates.map((rate) => rate.carrierMethod),
  );
  const matchedByMethod = new Map<ShippingCarrierMethod, ShippingRateRow>();

  for (const rate of activeRates) {
    if (matchedByMethod.has(rate.carrierMethod)) {
      continue;
    }
    if (rate.formatFilter !== maxFormat) {
      continue;
    }
    if (
      totalWeightGrams >= rate.minWeightGrams &&
      totalWeightGrams <= rate.maxWeightGrams
    ) {
      matchedByMethod.set(rate.carrierMethod, rate);
    }
  }

  const matchedRates = Array.from(matchedByMethod.values());
  const hasMissingMethodBracket =
    methodsInZone.size > 0 && matchedRates.length < methodsInZone.size;

  return { matchedRates, hasMissingMethodBracket };
}

function buildShippingOptionQuote(
  zoneRecord: ShippingZoneWithRatesRecord,
  rate: ShippingRateRow,
  discountedSubtotalCents: number,
  maxFormat: ShippingFormat,
  storeSettings: StoreSettings,
): ShippingOptionQuote {
  const { zone } = zoneRecord;

  if (zone.code === 'LOCAL_TOULOUSE') {
    const pickupDistrict =
      zone.pickupDistrict?.trim() || 'Quartier Saint-Cyprien, Toulouse (31300)';
    const pickupInstructions =
      zone.pickupInstructions?.trim() || storeSettings.pickupInstructions;

    return {
      rateId: rate.id,
      zoneId: zone.id,
      zoneCode: zone.code,
      zoneName: zone.name,
      carrierMethod: rate.carrierMethod,
      label: rate.label,
      estimatedDaysLabel: rate.estimatedDaysLabel,
      formatApplied: maxFormat,
      baseShippingCents: 0,
      effectiveCarrierCents: 0,
      isFreeShipping: true,
      freeShippingThresholdCents: 0,
      customsMode: 'NONE',
      customsSurchargeCents: 0,
      customsNotice: null,
      shippingTotalCents: 0,
      hideCarrierAddress: true,
      pickupDistrict,
      pickupInstructions,
      requiresRelayPoint: false,
    };
  }

  const baseShippingCents = rate.priceCents;
  const freeThreshold = zone.freeShippingThresholdCents;
  const isFreeShipping =
    freeThreshold !== null && discountedSubtotalCents >= freeThreshold;
  const effectiveCarrierCents = isFreeShipping ? 0 : baseShippingCents;
  const customsSurchargeCents =
    zone.customsMode === 'SURCHARGE_INCLUDED' ? zone.customsSurchargeCents : 0;
  const shippingTotalCents = effectiveCarrierCents + customsSurchargeCents;

  return {
    rateId: rate.id,
    zoneId: zone.id,
    zoneCode: zone.code,
    zoneName: zone.name,
    carrierMethod: rate.carrierMethod,
    label: rate.label,
    estimatedDaysLabel: rate.estimatedDaysLabel,
    formatApplied: maxFormat,
    baseShippingCents,
    effectiveCarrierCents,
    isFreeShipping,
    freeShippingThresholdCents: freeThreshold,
    customsMode: zone.customsMode,
    customsSurchargeCents,
    customsNotice: zone.customsMode === 'NONE' ? null : zone.customsNotice,
    shippingTotalCents,
    hideCarrierAddress: false,
    pickupDistrict: null,
    pickupInstructions: null,
    requiresRelayPoint: rate.carrierMethod === 'RELAY_POINT',
  };
}

export interface CalculateCheckoutShippingInput {
  cart: CartEvaluationResult;
  countryCode: string;
  postalCode: string;
  zonesWithRates: readonly ShippingZoneWithRatesRecord[];
  storeSettings: StoreSettings;
  selectedZoneCode?: ShippingZoneCode | null;
  selectedRateId?: string | null;
  selectedCarrierMethod?: ShippingCarrierMethod | null;
  now?: Date;
}

/**
 * Pure server-side multi-zone shipping & reverse-VAT checkout calculator (AD-2).
 * Uses integer cents (`_cents`), grams (`_grams`), and basis points (`_bps`).
 */
export function calculateCheckoutShipping(
  input: CalculateCheckoutShippingInput,
): CheckoutShippingQuote {
  const now = input.now ?? new Date();
  const normalizedCountry = input.countryCode.trim().toUpperCase();
  const normalizedPostal = input.postalCode.trim();
  const activeZones = input.zonesWithRates
    .filter((entry) => entry.zone.isActive)
    .sort((a, b) => {
      if (a.zone.sortOrder !== b.zone.sortOrder) {
        return a.zone.sortOrder - b.zone.sortOrder;
      }
      return a.zone.code.localeCompare(b.zone.code);
    });

  const routedZoneCode = resolveDestinationZoneCode(
    normalizedCountry,
    normalizedPostal,
    activeZones,
  );
  const totalWeightGrams = input.cart.totalWeightGrams;
  const maxFormat = computeMaxShippingFormat(input.cart);
  const discountedSubtotalCents = input.cart.totalTtcCents;

  const unavailableNotices: string[] = [];
  const availableOptions: ShippingOptionQuote[] = [];

  if (input.cart.items.length > 0) {
    const routedZone = activeZones.find((entry) => entry.zone.code === routedZoneCode);
    if (!routedZone) {
      unavailableNotices.push(
        "La livraison vers cette destination n'est actuellement pas disponible.",
      );
    } else {
      const { matchedRates, hasMissingMethodBracket } = selectMatchingRatesForZone(
        routedZone,
        totalWeightGrams,
        maxFormat,
      );
      if (matchedRates.length === 0) {
        unavailableNotices.push(
          "Aucun mode d'expédition transporteur ne correspond au poids ou au format de votre panier pour cette destination.",
        );
      } else {
        if (hasMissingMethodBracket) {
          unavailableNotices.push(
            "Certains modes d'expédition ne sont pas disponibles pour le poids ou le format de votre panier.",
          );
        }
        for (const rate of matchedRates) {
          availableOptions.push(
            buildShippingOptionQuote(
              routedZone,
              rate,
              discountedSubtotalCents,
              maxFormat,
              input.storeSettings,
            ),
          );
        }
      }
    }

    const toulouseZone = activeZones.find(
      (entry) => entry.zone.code === 'LOCAL_TOULOUSE',
    );
    if (!toulouseZone) {
      unavailableNotices.push(
        "Le retrait à l'atelier (Toulouse) est actuellement indisponible.",
      );
    } else {
      const { matchedRates } = selectMatchingRatesForZone(
        toulouseZone,
        totalWeightGrams,
        maxFormat,
      );
      if (matchedRates.length === 0) {
        unavailableNotices.push(
          "Le retrait à l'atelier (Toulouse) n'est pas disponible pour le poids ou le format de votre panier.",
        );
      } else {
        for (const rate of matchedRates) {
          availableOptions.push(
            buildShippingOptionQuote(
              toulouseZone,
              rate,
              discountedSubtotalCents,
              maxFormat,
              input.storeSettings,
            ),
          );
        }
      }
    }
  }

  let selectedOption: ShippingOptionQuote | null = null;
  const clientSpecifiedSelection = Boolean(
    input.selectedRateId || input.selectedZoneCode || input.selectedCarrierMethod,
  );

  if (input.selectedRateId) {
    selectedOption =
      availableOptions.find((option) => option.rateId === input.selectedRateId) ?? null;
  }
  if (!selectedOption && input.selectedZoneCode && input.selectedCarrierMethod) {
    selectedOption =
      availableOptions.find(
        (option) =>
          option.zoneCode === input.selectedZoneCode &&
          option.carrierMethod === input.selectedCarrierMethod,
      ) ?? null;
  }
  if (!selectedOption && input.selectedZoneCode) {
    selectedOption =
      availableOptions.find((option) => option.zoneCode === input.selectedZoneCode) ??
      null;
  }
  if (!selectedOption) {
    selectedOption = availableOptions[0] ?? null;
    if (clientSpecifiedSelection && availableOptions.length > 0) {
      unavailableNotices.push(
        "L'option de livraison précédente n'est plus disponible ; une alternative disponible a été sélectionnée.",
      );
    }
  }

  const shippingCents = selectedOption ? selectedOption.effectiveCarrierCents : 0;
  const customsSurchargeCents = selectedOption
    ? selectedOption.customsSurchargeCents
    : 0;
  const shippingTotalCents = selectedOption ? selectedOption.shippingTotalCents : 0;
  const totalTtcCents = discountedSubtotalCents + shippingTotalCents;

  const vatEnabled =
    input.storeSettings.vatEnabled && input.storeSettings.vatRateBps > 0;
  const vatRateBps = vatEnabled ? input.storeSettings.vatRateBps : 0;
  const totalHtCents = vatEnabled
    ? Math.round((totalTtcCents * 10000) / (10000 + vatRateBps))
    : totalTtcCents;
  const vatCents = vatEnabled ? totalTtcCents - totalHtCents : 0;

  return {
    cart: input.cart,
    destinationCountryCode: normalizedCountry,
    destinationPostalCode: normalizedPostal,
    routedZoneCode,
    totalWeightGrams,
    maxFormat,
    availableOptions,
    selectedOption,
    unavailableNotices,
    subtotalCents: input.cart.subtotalCents,
    totalDiscountCents: input.cart.totalDiscountCents,
    discountedSubtotalCents,
    shippingCents,
    customsSurchargeCents,
    shippingTotalCents,
    totalTtcCents,
    totalHtCents,
    vatCents,
    vatEnabled,
    vatRateBps,
    vatMention: input.storeSettings.vatMention,
    evaluatedAt: now.toISOString(),
  };
}
