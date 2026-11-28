import { formatEuroCents } from '@/lib/format';
import type { ProductAvailabilityResult } from '@/modules/inventory';
import type { StoreSettings } from '@/modules/settings';
import type {
  AppliedDiscountSummary,
  CartEvaluatedLine,
  CartEvaluationResult,
  CartItemInput,
  CartProductRecord,
  PromoRejection,
  PromotionWithTargetsRecord,
} from './schema';

interface MutableLine {
  productId: string;
  slug: string;
  sku: string;
  title: string;
  categoryIds: Set<string>;
  unitPriceCents: number;
  quantity: number;
  availableForSale: number;
  wasQuantityAdjusted: boolean;
  saleMode: CartProductRecord['product']['saleMode'];
  shipWindow: string | null;
  weightGrams: number;
  shippingFormat: CartProductRecord['product']['shippingFormat'];
  primaryImageUrl: string | null;
  primaryImageAlt: string;
  lineSubtotalCents: number;
  remainingCents: number;
  lineAutoDiscountCents: number;
  linePromoDiscountCents: number;
}

const SCOPE_PRIORITY: Record<PromotionWithTargetsRecord['promotion']['scope'], number> = {
  PRODUCT: 0,
  CATEGORY: 1,
  CART: 2,
};

const FRENCH_MONTHS: Readonly<Record<string, number>> = {
  janvier: 1,
  fevrier: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
};

/**
 * Extracts a comparable `YYYYMMDD` integer sort key from an ISO date (`YYYY-MM-DD`),
 * numeric French date (`DD/MM/YYYY`), or French month/year expression
 * (`début/mi-/fin + mois + année`) without altering the original label.
 */
export function parseShipWindowSortKey(rawWindow: string): number | null {
  const isoMatch = rawWindow.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    const year = Number.parseInt(isoMatch[1]!, 10);
    const month = Number.parseInt(isoMatch[2]!, 10);
    const day = Number.parseInt(isoMatch[3]!, 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return year * 10000 + month * 100 + day;
    }
  }

  const dmyMatch = rawWindow.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (dmyMatch) {
    const day = Number.parseInt(dmyMatch[1]!, 10);
    const month = Number.parseInt(dmyMatch[2]!, 10);
    const year = Number.parseInt(dmyMatch[3]!, 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return year * 10000 + month * 100 + day;
    }
  }

  const normalized = rawWindow
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const frMatch = normalized.match(
    /(?:(?:(debut|mi|fin)[\s-]+)|(?:(?:le\s+)?(\d{1,2})(?:er)?\s+))?(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(\d{4})\b/,
  );
  if (!frMatch) {
    return null;
  }

  const qualifier = frMatch[1];
  const explicitDay = frMatch[2] ? Number.parseInt(frMatch[2], 10) : null;
  const monthName = frMatch[3]!;
  const year = Number.parseInt(frMatch[4]!, 10);
  const month = FRENCH_MONTHS[monthName];
  if (!month) {
    return null;
  }

  let day = 15;
  if (explicitDay !== null && explicitDay >= 1 && explicitDay <= 31) {
    day = explicitDay;
  } else if (qualifier === 'debut') {
    day = 1;
  } else if (qualifier === 'mi') {
    day = 15;
  } else if (qualifier === 'fin') {
    day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  return year * 10000 + month * 100 + day;
}

/**
 * Selects the latest preorder ship window verbatim (never truncating text).
 */
export function selectLatestShipWindow(windows: readonly string[]): string | null {
  const nonEmpty = windows.map((w) => w.trim()).filter(Boolean);
  if (nonEmpty.length === 0) {
    return null;
  }
  if (nonEmpty.length === 1) {
    return nonEmpty[0]!;
  }

  let bestWindow: string | null = null;
  let bestKey = -1;

  for (const win of nonEmpty) {
    const key = parseShipWindowSortKey(win);
    if (key !== null && key > bestKey) {
      bestKey = key;
      bestWindow = win;
    }
  }

  return bestWindow ?? nonEmpty[nonEmpty.length - 1] ?? null;
}

function isWithinDateWindow(promo: PromotionWithTargetsRecord['promotion'], now: Date): boolean {
  const nowMs = now.getTime();
  if (promo.startsAt && promo.startsAt.getTime() > nowMs) {
    return false;
  }
  if (promo.endsAt && promo.endsAt.getTime() < nowMs) {
    return false;
  }
  return true;
}

function getEligibleLines(
  lines: MutableLine[],
  record: PromotionWithTargetsRecord,
): MutableLine[] {
  const { scope } = record.promotion;
  if (scope === 'CART') {
    return lines.filter((line) => line.remainingCents > 0);
  }
  if (scope === 'PRODUCT') {
    const productSet = new Set(record.targetProductIds);
    return lines.filter((line) => line.remainingCents > 0 && productSet.has(line.productId));
  }
  const categorySet = new Set(record.targetCategoryIds);
  return lines.filter((line) => {
    if (line.remainingCents <= 0) {
      return false;
    }
    for (const catId of line.categoryIds) {
      if (categorySet.has(catId)) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Reconciled integer-cent discount allocator using `Math.round` per line
 * so line discounts always sum exactly to `totalDiscount` and never exceed remaining cents.
 */
function allocateDiscountAcrossLines(
  eligibleLines: MutableLine[],
  totalDiscount: number,
  targetField: 'lineAutoDiscountCents' | 'linePromoDiscountCents',
): number {
  const remainingTotal = eligibleLines.reduce((sum, line) => sum + line.remainingCents, 0);
  if (remainingTotal <= 0 || totalDiscount <= 0) {
    return 0;
  }

  const cappedDiscount = Math.min(remainingTotal, Math.max(0, Math.trunc(totalDiscount)));
  if (cappedDiscount === 0) {
    return 0;
  }

  const entries = eligibleLines.map((line, index) => {
    const exactShare = (cappedDiscount * line.remainingCents) / remainingTotal;
    const roundedShare = Math.min(line.remainingCents, Math.round(exactShare));
    return {
      line,
      index,
      exactShare,
      allocated: roundedShare,
    };
  });

  let allocatedSum = entries.reduce((sum, entry) => sum + entry.allocated, 0);
  let delta = cappedDiscount - allocatedSum;

  if (delta > 0) {
    const byNeed = [...entries].sort((a, b) => {
      const diffA = a.exactShare - a.allocated;
      const diffB = b.exactShare - b.allocated;
      if (diffB !== diffA) {
        return diffB - diffA;
      }
      return a.index - b.index;
    });

    for (const entry of byNeed) {
      if (delta === 0) {
        break;
      }
      if (entry.allocated < entry.line.remainingCents) {
        entry.allocated += 1;
        delta -= 1;
      }
    }
  } else if (delta < 0) {
    const byExcess = [...entries].sort((a, b) => {
      const diffA = a.exactShare - a.allocated;
      const diffB = b.exactShare - b.allocated;
      if (diffA !== diffB) {
        return diffA - diffB;
      }
      return b.index - a.index;
    });

    for (const entry of byExcess) {
      if (delta === 0) {
        break;
      }
      if (entry.allocated > 0) {
        entry.allocated -= 1;
        delta += 1;
      }
    }
  }

  allocatedSum = 0;
  for (const entry of entries) {
    if (entry.allocated > 0) {
      entry.line.remainingCents -= entry.allocated;
      entry.line[targetField] += entry.allocated;
      allocatedSum += entry.allocated;
    }
  }

  return allocatedSum;
}

function computePromotionDiscountCents(
  eligibleRemainingCents: number,
  promo: PromotionWithTargetsRecord['promotion'],
): number {
  if (eligibleRemainingCents <= 0 || promo.discountValue <= 0) {
    return 0;
  }
  if (promo.discountType === 'PERCENT') {
    const clampedBps = Math.min(10000, Math.max(0, promo.discountValue));
    return Math.min(
      eligibleRemainingCents,
      Math.round((eligibleRemainingCents * clampedBps) / 10000),
    );
  }
  return Math.min(eligibleRemainingCents, promo.discountValue);
}

export interface CalculateCartPricingInput {
  requestedItems: readonly CartItemInput[];
  productsById: ReadonlyMap<string, CartProductRecord>;
  availabilityByProductId: Readonly<Record<string, ProductAvailabilityResult>>;
  automaticCampaigns: readonly PromotionWithTargetsRecord[];
  promoCandidate: PromotionWithTargetsRecord | null;
  requestedPromoCode: string | null;
  storeSettings: StoreSettings;
  now?: Date;
}

/**
 * Pure server-side TTC cart pricing & promotion engine (AD-2).
 * Uses integer cents (`_cents`) and basis points (`_bps`), zero money floats,
 * reconciled `Math.round`, automatic campaigns before 1 promo code max,
 * floor at `0,00 €`, and reverse VAT extraction (`HT + TVA = TTC`).
 */
export function calculateCartPricing(
  input: CalculateCartPricingInput,
): CartEvaluationResult {
  const now = input.now ?? new Date();
  const notices: string[] = [];

  // Deduplicate requested productIds while preserving first-seen order
  const mergedQuantities = new Map<string, number>();
  for (const item of input.requestedItems) {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      continue;
    }
    const safeQuantity = Math.trunc(item.quantity);
    if (safeQuantity <= 0) {
      continue;
    }
    const prev = mergedQuantities.get(item.productId) ?? 0;
    mergedQuantities.set(item.productId, prev + safeQuantity);
  }

  const lines: MutableLine[] = [];
  let removedUnavailableCount = 0;

  for (const [productId, requestedQty] of mergedQuantities.entries()) {
    const record = input.productsById.get(productId);
    const availability = input.availabilityByProductId[productId];
    if (!record || !availability || !availability.isPurchasable || availability.availableForSale <= 0) {
      removedUnavailableCount += 1;
      continue;
    }

    const cappedQty = Math.min(requestedQty, availability.availableForSale);
    const wasQuantityAdjusted = cappedQty < requestedQty;
    if (wasQuantityAdjusted) {
      notices.push(
        `Quantité ajustée au maximum disponible (${availability.availableForSale}) pour « ${record.product.title} ».`,
      );
    }

    const lineSubtotalCents = record.product.priceCents * cappedQty;
    lines.push({
      productId: record.product.id,
      slug: record.product.slug,
      sku: record.product.sku,
      title: record.product.title,
      categoryIds: new Set(record.categoryIds),
      unitPriceCents: record.product.priceCents,
      quantity: cappedQty,
      availableForSale: availability.availableForSale,
      wasQuantityAdjusted,
      saleMode: record.product.saleMode,
      shipWindow: availability.shipWindow,
      weightGrams: record.product.weightGrams,
      shippingFormat: record.product.shippingFormat,
      primaryImageUrl: record.primaryImageUrl,
      primaryImageAlt: record.primaryImageAlt,
      lineSubtotalCents,
      remainingCents: lineSubtotalCents,
      lineAutoDiscountCents: 0,
      linePromoDiscountCents: 0,
    });
  }

  if (removedUnavailableCount > 0) {
    notices.unshift(
      removedUnavailableCount === 1
        ? 'Un article de votre panier n’est plus disponible et a été retiré.'
        : `${removedUnavailableCount} articles de votre panier ne sont plus disponibles et ont été retirés.`,
    );
  }

  const subtotalCents = lines.reduce((sum, line) => sum + line.lineSubtotalCents, 0);

  // 1. Apply active automatic campaigns (`code IS NULL`) deterministically
  const sortedCampaigns = [...input.automaticCampaigns]
    .filter((entry) => entry.promotion.code === null && entry.promotion.isActive)
    .sort((a, b) => {
      const scopeDiff = SCOPE_PRIORITY[a.promotion.scope] - SCOPE_PRIORITY[b.promotion.scope];
      if (scopeDiff !== 0) {
        return scopeDiff;
      }
      const createdDiff =
        a.promotion.createdAt.getTime() - b.promotion.createdAt.getTime();
      if (createdDiff !== 0) {
        return createdDiff;
      }
      return a.promotion.id.localeCompare(b.promotion.id);
    });

  const appliedAutoCampaigns: AppliedDiscountSummary[] = [];
  let autoDiscountCents = 0;
  let hasNonStackableAutoCampaign = false;

  for (const campaign of sortedCampaigns) {
    const promo = campaign.promotion;
    if (!isWithinDateWindow(promo, now)) {
      continue;
    }
    if (subtotalCents < promo.minSubtotalCents) {
      continue;
    }
    if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
      continue;
    }
    if (autoDiscountCents > 0 && (!promo.isStackable || hasNonStackableAutoCampaign)) {
      continue;
    }

    const eligibleLines = getEligibleLines(lines, campaign);
    const eligibleRemainingCents = eligibleLines.reduce(
      (sum, line) => sum + line.remainingCents,
      0,
    );
    const targetDiscount = computePromotionDiscountCents(eligibleRemainingCents, promo);
    if (targetDiscount <= 0) {
      continue;
    }

    const appliedCents = allocateDiscountAcrossLines(
      eligibleLines,
      targetDiscount,
      'lineAutoDiscountCents',
    );
    if (appliedCents > 0) {
      autoDiscountCents += appliedCents;
      if (!promo.isStackable) {
        hasNonStackableAutoCampaign = true;
      }
      appliedAutoCampaigns.push({
        id: promo.id,
        name: promo.name,
        code: null,
        scope: promo.scope,
        discountType: promo.discountType,
        discountValue: promo.discountValue,
        discountCents: appliedCents,
      });
    }
  }

  // 2. Evaluate at most 1 promo code after automatic campaigns
  let appliedPromo: AppliedDiscountSummary | null = null;
  let promoRejection: PromoRejection | null = null;
  let promoDiscountCents = 0;

  if (input.requestedPromoCode) {
    const code = input.requestedPromoCode;
    if (lines.length === 0) {
      promoRejection = {
        code,
        reason: 'EMPTY_CART',
        message: 'Ajoutez au moins une création avant d’appliquer un code promo.',
      };
    } else if (!input.promoCandidate || input.promoCandidate.promotion.code !== code) {
      promoRejection = {
        code,
        reason: 'CODE_INVALID',
        message: 'Ce code promotionnel est introuvable ou invalide.',
      };
    } else {
      const candidate = input.promoCandidate;
      const promo = candidate.promotion;
      const nowMs = now.getTime();

      if (!promo.isActive) {
        promoRejection = {
          code,
          reason: 'CODE_INACTIVE',
          message: 'Ce code promotionnel n’est plus actif.',
        };
      } else if (promo.startsAt && promo.startsAt.getTime() > nowMs) {
        promoRejection = {
          code,
          reason: 'CODE_NOT_STARTED',
          message: 'Ce code promotionnel n’est pas encore actif.',
        };
      } else if (promo.endsAt && promo.endsAt.getTime() < nowMs) {
        promoRejection = {
          code,
          reason: 'CODE_EXPIRED',
          message: 'Ce code promotionnel a expiré.',
        };
      } else if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
        promoRejection = {
          code,
          reason: 'CODE_EXHAUSTED',
          message: 'Ce code promotionnel a atteint sa limite d’utilisation.',
        };
      } else if (subtotalCents < promo.minSubtotalCents) {
        promoRejection = {
          code,
          reason: 'MIN_SUBTOTAL_NOT_MET',
          message: `Ce code s’applique dès ${formatEuroCents(promo.minSubtotalCents)} d’achat.`,
        };
      } else if (autoDiscountCents > 0 && !promo.isStackable) {
        promoRejection = {
          code,
          reason: 'CODE_NOT_STACKABLE',
          message:
            'Ce code promotionnel n’est pas cumulable avec la remise automatique appliquée.',
        };
      } else {
        const eligibleLines = getEligibleLines(lines, candidate);
        const eligibleRemainingCents = eligibleLines.reduce(
          (sum, line) => sum + line.remainingCents,
          0,
        );

        if (eligibleLines.length === 0 || eligibleRemainingCents <= 0) {
          promoRejection = {
            code,
            reason: 'CODE_NOT_APPLICABLE',
            message: 'Ce code promotionnel ne s’applique à aucun article de votre panier.',
          };
        } else {
          const targetDiscount = computePromotionDiscountCents(eligibleRemainingCents, promo);
          if (targetDiscount <= 0) {
            promoRejection = {
              code,
              reason: 'CODE_NOT_APPLICABLE',
              message: 'Ce code promotionnel ne s’applique à aucun article de votre panier.',
            };
          } else {
            promoDiscountCents = allocateDiscountAcrossLines(
              eligibleLines,
              targetDiscount,
              'linePromoDiscountCents',
            );
            if (promoDiscountCents <= 0) {
              promoRejection = {
                code,
                reason: 'CODE_NOT_APPLICABLE',
                message: 'Ce code promotionnel ne s’applique à aucun article de votre panier.',
              };
            } else {
              appliedPromo = {
                id: promo.id,
                name: promo.name,
                code: promo.code,
                scope: promo.scope,
                discountType: promo.discountType,
                discountValue: promo.discountValue,
                discountCents: promoDiscountCents,
              };
            }
          }
        }
      }
    }
  }

  const totalDiscountCents = autoDiscountCents + promoDiscountCents;
  const totalTtcCents = Math.max(0, subtotalCents - totalDiscountCents);

  const vatEnabled =
    input.storeSettings.vatEnabled && input.storeSettings.vatRateBps > 0;
  const vatRateBps = vatEnabled ? input.storeSettings.vatRateBps : 0;
  const totalHtCents = vatEnabled
    ? Math.round((totalTtcCents * 10000) / (10000 + vatRateBps))
    : totalTtcCents;
  const vatCents = vatEnabled ? totalTtcCents - totalHtCents : 0;

  const evaluatedLines: CartEvaluatedLine[] = lines.map((line) => ({
    productId: line.productId,
    slug: line.slug,
    sku: line.sku,
    title: line.title,
    unitPriceCents: line.unitPriceCents,
    quantity: line.quantity,
    availableForSale: line.availableForSale,
    wasQuantityAdjusted: line.wasQuantityAdjusted,
    saleMode: line.saleMode,
    shipWindow: line.shipWindow,
    weightGrams: line.weightGrams,
    shippingFormat: line.shippingFormat,
    primaryImageUrl: line.primaryImageUrl,
    primaryImageAlt: line.primaryImageAlt,
    lineSubtotalCents: line.lineSubtotalCents,
    lineAutoDiscountCents: line.lineAutoDiscountCents,
    linePromoDiscountCents: line.linePromoDiscountCents,
    lineTotalCents: line.remainingCents,
  }));

  const totalQuantity = evaluatedLines.reduce((sum, line) => sum + line.quantity, 0);
  const totalWeightGrams = evaluatedLines.reduce(
    (sum, line) => sum + line.weightGrams * line.quantity,
    0,
  );

  const hasPreorderItems = evaluatedLines.some((line) => line.saleMode === 'PREORDER');
  const hasClassicItems = evaluatedLines.some((line) => line.saleMode === 'CLASSIC');
  const orderType = hasPreorderItems
    ? hasClassicItems
      ? 'MIXED'
      : 'PREORDER'
    : 'CLASSIC';
  const preorderShipWindows: string[] = [];
  for (const line of evaluatedLines) {
    if (line.saleMode === 'PREORDER' && line.shipWindow && !preorderShipWindows.includes(line.shipWindow)) {
      preorderShipWindows.push(line.shipWindow);
    }
  }
  const consolidatedShipWindow = hasPreorderItems
    ? selectLatestShipWindow(preorderShipWindows)
    : null;

  return {
    items: evaluatedLines,
    totalQuantity,
    totalWeightGrams,
    subtotalCents,
    autoDiscountCents,
    promoDiscountCents,
    totalDiscountCents,
    totalTtcCents,
    totalHtCents,
    vatCents,
    vatEnabled,
    vatRateBps,
    vatMention: input.storeSettings.vatMention,
    appliedAutoCampaigns,
    appliedPromo,
    promoRejection,
    hasPreorderItems,
    isMixedPreorderCart: hasPreorderItems && hasClassicItems,
    orderType,
    preorderShipWindows,
    consolidatedShipWindow,
    notices,
    evaluatedAt: now.toISOString(),
  };
}
