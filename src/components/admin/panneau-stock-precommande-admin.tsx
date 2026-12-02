'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRightLeft, ExternalLink, PackagePlus, Plane, Ship } from 'lucide-react';
import { useNotificationToast } from '@/components/storefront/notification-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ActionResult } from '@/lib/action-result';
import { PRODUCT_SALE_MODE_LABELS } from '@/lib/format';
import type { AdminProductListItem } from '@/modules/catalog';
import {
  computeFreeSurplusFromArrival,
  computeProductAvailability,
  STOCK_ADJUSTMENT_REASON_LABELS,
  type AdminProductInventoryContext,
  type StockAdjustmentReason,
} from '@/modules/inventory';
import { ModaleAdmin } from './modale-admin';

export interface StockPrecommandeActions {
  getProductInventory: (
    productId: string,
  ) => Promise<ActionResult<AdminProductInventoryContext>>;
  applyStockOperation: (
    rawInput: unknown,
  ) => Promise<ActionResult<AdminProductInventoryContext>>;
}

interface PanneauStockPrecommandeAdminProps {
  product: AdminProductListItem;
  actions: StockPrecommandeActions;
  onBack: () => void;
  onUpdated: () => void;
}

function buildInitialContext(product: AdminProductListItem): AdminProductInventoryContext {
  const activeReserved = product.availability.activeReserved;
  return {
    productId: product.id,
    slug: product.slug,
    sku: product.sku,
    title: product.title,
    saleMode: product.saleMode,
    stockQuantity: product.stockQuantity,
    preorderQuota: product.preorderQuota,
    preorderSoldCount: product.preorderSoldCount,
    preorderShipWindow: product.preorderShipWindow,
    lowStockThreshold: product.lowStockThreshold,
    pendingPreorderOwed: product.pendingPreorderOwedUnits,
    activeClassicReserved: product.saleMode === 'CLASSIC' ? activeReserved : 0,
    activePreorderReserved: product.saleMode === 'PREORDER' ? activeReserved : 0,
    availability: product.availability,
    minClassicStock: product.saleMode === 'CLASSIC' ? activeReserved : 0,
    minPreorderQuota:
      Math.max(product.preorderSoldCount, product.pendingPreorderOwedUnits) +
      (product.saleMode === 'PREORDER' ? activeReserved : 0),
    adjustments: [],
  };
}

function parseStrictNumber(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return Number.NaN;
  }
  return Number(trimmed);
}

function getAvailabilityBadgeVariant(
  status: AdminProductInventoryContext['availability']['status'],
): 'default' | 'preorder' | 'unavailable' | 'soldout' {
  switch (status) {
    case 'PREORDER':
      return 'preorder';
    case 'TEMPORARILY_UNAVAILABLE':
      return 'unavailable';
    case 'SOLD_OUT':
      return 'soldout';
    case 'IN_STOCK':
    default:
      return 'default';
  }
}

function formatDateTimeFr(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function formatDelta(delta: number): string {
  if (delta > 0) {
    return `+${delta}`;
  }
  return String(delta);
}

function formatReasonLabel(reason: string): string {
  if (reason in STOCK_ADJUSTMENT_REASON_LABELS) {
    return STOCK_ADJUSTMENT_REASON_LABELS[reason as StockAdjustmentReason];
  }
  return reason;
}

export function PanneauStockPrecommandeAdmin({
  product,
  actions,
  onBack,
  onUpdated,
}: PanneauStockPrecommandeAdminProps) {
  const { notify } = useNotificationToast();

  const [context, setContext] = React.useState<AdminProductInventoryContext>(() =>
    buildInitialContext(product),
  );
  const [loadingContext, setLoadingContext] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // CLASSIC: Arrivage / Ajustement
  const [adjustReason, setAdjustReason] = React.useState<'ARRIVAL' | 'ADJUSTMENT'>('ARRIVAL');
  const [adjustDelta, setAdjustDelta] = React.useState('');
  const [adjustBatchLabel, setAdjustBatchLabel] = React.useState('');

  // CLASSIC -> PREORDER
  const [switchPreorderQuota, setSwitchPreorderQuota] = React.useState(() =>
    String(Math.max(product.preorderQuota, product.preorderSoldCount)),
  );
  const [switchPreorderWindow, setSwitchPreorderWindow] = React.useState(
    product.preorderShipWindow ?? '',
  );
  const [switchPreorderBatch, setSwitchPreorderBatch] = React.useState('');

  // PREORDER: Config
  const [preorderQuotaInput, setPreorderQuotaInput] = React.useState(
    String(product.preorderQuota),
  );
  const [preorderShipWindowInput, setPreorderShipWindowInput] = React.useState(
    product.preorderShipWindow ?? '',
  );
  const [preorderBatchInput, setPreorderBatchInput] = React.useState('');

  // PREORDER -> CLASSIC: Assistant surplus libre
  const [arrivalReceivedInput, setArrivalReceivedInput] = React.useState('');
  const [freeSurplusInput, setFreeSurplusInput] = React.useState(String(product.stockQuantity));
  const [switchClassicBatchInput, setSwitchClassicBatchInput] = React.useState('');

  // Confirmation modale avant passage à 0 disponible
  const [pendingZeroAction, setPendingZeroAction] = React.useState<{
    payload: Record<string, unknown>;
    title: string;
    description: string;
    confirmLabel: string;
    resetFields?: () => void;
  } | null>(null);

  const actionsRef = React.useRef(actions);
  const notifyRef = React.useRef(notify);
  const reqSeqRef = React.useRef(0);

  React.useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  React.useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const dirtyRef = React.useRef({
    preorder: false,
    switchClassic: false,
    switchPreorder: false,
  });

  React.useEffect(() => {
    let active = true;
    const seq = ++reqSeqRef.current;

    void actionsRef.current
      .getProductInventory(product.id)
      .then((res) => {
        if (!active || seq !== reqSeqRef.current) {
          return;
        }
        if (res.ok) {
          setContext(res.data);
          if (!dirtyRef.current.preorder) {
            setPreorderQuotaInput(String(res.data.preorderQuota));
            setPreorderShipWindowInput(res.data.preorderShipWindow ?? '');
          }
          if (!dirtyRef.current.switchPreorder) {
            setSwitchPreorderQuota(
              String(Math.max(res.data.preorderQuota, res.data.minPreorderQuota)),
            );
            setSwitchPreorderWindow(res.data.preorderShipWindow ?? '');
          }
          if (!dirtyRef.current.switchClassic) {
            setFreeSurplusInput(String(res.data.stockQuantity));
          }
        } else {
          setErrorMessage(res.message);
          notifyRef.current({
            variant: 'destructive',
            title: 'Chargement stock impossible',
            description: res.message,
          });
        }
      })
      .catch(() => {
        if (active && seq === reqSeqRef.current) {
          setErrorMessage('Impossible de charger les données de stock.');
        }
      })
      .finally(() => {
        if (active && seq === reqSeqRef.current) {
          setLoadingContext(false);
        }
      });

    return () => {
      active = false;
    };
  }, [product.id]);

  function showOperationError(message: string) {
    setErrorMessage(message);
    notify({
      variant: 'destructive',
      title: 'Opération stock refusée',
      description: message,
    });
  }

  async function executeOperation(
    payload: Record<string, unknown>,
    getNotice: (ctx: AdminProductInventoryContext) => { title: string; description: string },
    resetFields?: () => void,
  ) {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await actions.applyStockOperation(payload);
      if (!result.ok) {
        if (result.field === 'confirmZeroAvailable' && !payload.confirmZeroAvailable) {
          setPendingZeroAction({
            payload,
            title: 'Confirmer le passage à 0 disponible ?',
            description: result.message,
            confirmLabel: 'Confirmer le passage à 0',
            resetFields,
          });
          return;
        }
        setPendingZeroAction(null);
        showOperationError(result.message);
        return;
      }

      reqSeqRef.current += 1;
      setContext(result.data);
      dirtyRef.current = {
        preorder: false,
        switchClassic: false,
        switchPreorder: false,
      };
      setPreorderQuotaInput(String(result.data.preorderQuota));
      setPreorderShipWindowInput(result.data.preorderShipWindow ?? '');
      setSwitchPreorderQuota(
        String(Math.max(result.data.preorderQuota, result.data.minPreorderQuota)),
      );
      setSwitchPreorderWindow(result.data.preorderShipWindow ?? '');
      setFreeSurplusInput(String(result.data.stockQuantity));
      resetFields?.();
      setPendingZeroAction(null);

      const notice = getNotice(result.data);
      notify({
        title: notice.title,
        description: notice.description,
      });
      onUpdated();
    } catch {
      setPendingZeroAction(null);
      showOperationError('Une erreur technique est survenue lors de la mise à jour du stock.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleAdjustStockSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedDelta = parseStrictNumber(adjustDelta);
    const payload = {
      operation: 'ADJUST_STOCK',
      productId: context.productId,
      delta: parsedDelta,
      reason: adjustReason,
      batchLabel: adjustBatchLabel.trim() || null,
      confirmZeroAvailable: false,
    };
    const resetFields = () => {
      setAdjustDelta('');
      setAdjustBatchLabel('');
    };

    if (
      Number.isInteger(parsedDelta) &&
      parsedDelta !== 0 &&
      context.saleMode === 'CLASSIC'
    ) {
      const nextStock = context.stockQuantity + parsedDelta;
      if (nextStock >= context.minClassicStock && nextStock <= 1_000_000) {
        const nextAvail = computeProductAvailability({
          saleMode: 'CLASSIC',
          stockQuantity: nextStock,
          preorderQuota: context.preorderQuota,
          preorderSoldCount: context.preorderSoldCount,
          preorderShipWindow: context.preorderShipWindow,
          activeReservedQuantity: context.activeClassicReserved,
        });
        if (context.availability.availableForSale > 0 && nextAvail.availableForSale === 0) {
          setPendingZeroAction({
            payload,
            title: `Passer ce produit à 0 disponible (${nextAvail.label}) ?`,
            description: `Le stock physique passera de ${context.stockQuantity} à ${nextStock} unité(s). En boutique, « ${context.title} » affichera immédiatement le statut « ${nextAvail.label} ».`,
            confirmLabel: 'Confirmer le passage à 0',
            resetFields,
          });
          return;
        }
      }
    }

    void executeOperation(
      payload,
      () => ({
        title: adjustReason === 'ARRIVAL' ? 'Arrivage enregistré' : 'Stock ajusté',
        description: `Stock physique mis à jour pour « ${context.title} ».`,
      }),
      resetFields,
    );
  }

  function handleUpdatePreorderSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedQuota = parseStrictNumber(preorderQuotaInput);
    const trimmedWindow = preorderShipWindowInput.trim();
    const payload = {
      operation: 'UPDATE_PREORDER',
      productId: context.productId,
      preorderQuota: parsedQuota,
      preorderShipWindow: trimmedWindow,
      batchLabel: preorderBatchInput.trim() || null,
      confirmZeroAvailable: false,
    };
    const resetFields = () => {
      setPreorderBatchInput('');
    };

    if (
      Number.isInteger(parsedQuota) &&
      parsedQuota >= context.minPreorderQuota &&
      trimmedWindow.length > 0 &&
      context.saleMode === 'PREORDER'
    ) {
      const nextAvail = computeProductAvailability({
        saleMode: 'PREORDER',
        stockQuantity: context.stockQuantity,
        preorderQuota: parsedQuota,
        preorderSoldCount: context.preorderSoldCount,
        preorderShipWindow: trimmedWindow,
        activeReservedQuantity: context.activePreorderReserved,
      });
      if (context.availability.availableForSale > 0 && nextAvail.availableForSale === 0) {
        setPendingZeroAction({
          payload,
          title: `Passer la précommande à 0 disponible (${nextAvail.label}) ?`,
          description: `Avec un quota de ${parsedQuota} unité(s), il ne restera aucune unité disponible à la précommande. Le produit affichera « ${nextAvail.label} » en boutique.`,
          confirmLabel: 'Confirmer le passage à 0',
          resetFields,
        });
        return;
      }
    }

    void executeOperation(
      payload,
      () => ({
        title: 'Précommande mise à jour',
        description: `Le quota et la fenêtre d’expédition de « ${context.title} » ont été enregistrés.`,
      }),
      resetFields,
    );
  }

  function handleArrivalReceivedChange(rawValue: string) {
    dirtyRef.current.switchClassic = true;
    setArrivalReceivedInput(rawValue);
    const parsed = parseStrictNumber(rawValue);
    if (Number.isInteger(parsed) && parsed >= 0) {
      const computed = computeFreeSurplusFromArrival(parsed, context.pendingPreorderOwed);
      setFreeSurplusInput(String(computed));
    }
  }

  function handleSwitchToClassicSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedSurplus = parseStrictNumber(freeSurplusInput);
    const hasReceivedInput = arrivalReceivedInput.trim().length > 0;
    const parsedReceived = parseStrictNumber(arrivalReceivedInput);

    const payload = {
      operation: 'SWITCH_TO_CLASSIC',
      productId: context.productId,
      freeSurplusStock: parsedSurplus,
      receivedUnits: hasReceivedInput ? parsedReceived : null,
      batchLabel: switchClassicBatchInput.trim() || null,
      confirmZeroAvailable: false,
    };
    const resetFields = () => {
      setArrivalReceivedInput('');
      setSwitchClassicBatchInput('');
    };

    const withinArrivalSurplus =
      !hasReceivedInput ||
      (Number.isInteger(parsedReceived) &&
        parsedReceived >= 0 &&
        Number.isInteger(parsedSurplus) &&
        parsedSurplus <= computeFreeSurplusFromArrival(parsedReceived, context.pendingPreorderOwed));

    if (
      Number.isInteger(parsedSurplus) &&
      parsedSurplus >= context.activeClassicReserved &&
      withinArrivalSurplus &&
      context.saleMode === 'PREORDER'
    ) {
      const nextAvail = computeProductAvailability({
        saleMode: 'CLASSIC',
        stockQuantity: parsedSurplus,
        preorderQuota: context.preorderQuota,
        preorderSoldCount: context.preorderSoldCount,
        preorderShipWindow: context.preorderShipWindow,
        activeReservedQuantity: context.activeClassicReserved,
      });
      if (context.availability.availableForSale > 0 && nextAvail.availableForSale === 0) {
        setPendingZeroAction({
          payload,
          title: `Basculer en classique avec 0 surplus disponible (${nextAvail.label}) ?`,
          description: `Les ${context.pendingPreorderOwed} unité(s) dues en précommande restent protégées, et le stock en vente classique sera de 0 (statut « ${nextAvail.label} » en boutique).`,
          confirmLabel: 'Confirmer la bascule à 0',
          resetFields,
        });
        return;
      }
    }

    void executeOperation(
      payload,
      () => ({
        title: 'Bascule en vente classique effectuée',
        description: `« ${context.title} » est désormais en vente classique avec ${Number.isInteger(parsedSurplus) ? parsedSurplus : 0} unité(s) de surplus libre.`,
      }),
      resetFields,
    );
  }

  function handleSwitchToPreorderSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedQuota = parseStrictNumber(switchPreorderQuota);
    const trimmedWindow = switchPreorderWindow.trim();
    const payload = {
      operation: 'SWITCH_TO_PREORDER',
      productId: context.productId,
      preorderQuota: parsedQuota,
      preorderShipWindow: trimmedWindow,
      batchLabel: switchPreorderBatch.trim() || null,
      confirmZeroAvailable: false,
    };
    const resetFields = () => {
      setSwitchPreorderBatch('');
    };

    if (
      Number.isInteger(parsedQuota) &&
      parsedQuota >= context.minPreorderQuota &&
      trimmedWindow.length > 0 &&
      context.saleMode === 'CLASSIC'
    ) {
      const nextAvail = computeProductAvailability({
        saleMode: 'PREORDER',
        stockQuantity: context.stockQuantity,
        preorderQuota: parsedQuota,
        preorderSoldCount: context.preorderSoldCount,
        preorderShipWindow: trimmedWindow,
        activeReservedQuantity: context.activePreorderReserved,
      });
      if (context.availability.availableForSale > 0 && nextAvail.availableForSale === 0) {
        setPendingZeroAction({
          payload,
          title: `Passer en précommande avec 0 disponible (${nextAvail.label}) ?`,
          description: `Avec un quota de ${parsedQuota} unité(s), aucune unité ne sera disponible à la précommande en boutique (« ${nextAvail.label} »).`,
          confirmLabel: 'Confirmer le passage à 0',
          resetFields,
        });
        return;
      }
    }

    void executeOperation(
      payload,
      () => ({
        title: 'Passage en mode précommande effectué',
        description: `« ${context.title} » est désormais en précommande (${trimmedWindow}).`,
      }),
      resetFields,
    );
  }

  const parsedDeltaPreview = parseStrictNumber(adjustDelta);
  const deltaPreviewValid = Number.isInteger(parsedDeltaPreview) && parsedDeltaPreview !== 0;
  const projectedStock = deltaPreviewValid
    ? context.stockQuantity + parsedDeltaPreview
    : context.stockQuantity;

  const parsedReceivedPreview = parseStrictNumber(arrivalReceivedInput);
  const hasReceivedPreview =
    Number.isInteger(parsedReceivedPreview) && parsedReceivedPreview >= 0;

  return (
    <div className="space-y-6" data-admin="stock-preorder-panel">
      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-2xl font-semibold text-[#18181B]">
              Stock &amp; Précommande : {context.title}
            </h2>
            <Badge
              variant={getAvailabilityBadgeVariant(context.availability.status)}
              data-admin="stock-panel-badge"
            >
              {context.availability.label}
            </Badge>
          </div>
          <p className="text-xs text-[#52525B]">
            SKU {context.sku} · Mode actuel :{' '}
            <strong className="text-[#18181B]">
              {PRODUCT_SALE_MODE_LABELS[context.saleMode]}
            </strong>{' '}
            ·{' '}
            <Link
              href={`/produits/${context.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring-light inline-flex items-center gap-1 font-semibold text-[#7E5E16] underline underline-offset-2"
            >
              Voir la fiche boutique
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </Link>
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          className="rounded-[8px]"
          data-admin="stock-panel-back"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          Retour à la liste
        </Button>
      </div>

      {/* Compteurs temps réel */}
      <section
        aria-label="Indicateurs de stock et réservations"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[#52525B]">
            Disponible à la vente
          </p>
          <p
            className="mt-1 tabular-nums text-2xl font-semibold text-[#18181B]"
            data-admin="kpi-available"
          >
            {context.availability.availableForSale}
          </p>
          <p className="mt-1 tabular-nums text-xs text-[#52525B]">
            {context.saleMode === 'CLASSIC'
              ? `Stock physique : ${context.stockQuantity}`
              : `Quota : ${context.preorderQuota} · Vendues : ${context.preorderSoldCount}`}
          </p>
        </div>

        <div
          className={`rounded-[12px] border p-4 ${
            context.pendingPreorderOwed > 0
              ? 'border-[#C5A049] bg-[#FAF3E1]'
              : 'border-[#E4E2DD] bg-[#FFFFFF]'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[#52525B]">
            Unités dues PREORDER_PAID
          </p>
          <p
            className="mt-1 tabular-nums text-2xl font-semibold text-[#18181B]"
            data-admin="kpi-preorder-owed"
          >
            {context.pendingPreorderOwed}
          </p>
          <p className="mt-1 text-xs text-[#52525B]">
            Commandes prépayées en attente d’expédition
          </p>
        </div>

        <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[#52525B]">
            Réservations actives (panier)
          </p>
          <p
            className="mt-1 tabular-nums text-sm font-semibold text-[#18181B]"
            data-admin="kpi-active-reservations"
          >
            Classique : {context.activeClassicReserved} · Préco. : {context.activePreorderReserved}
          </p>
          <p className="mt-1 text-xs text-[#52525B]">
            Paiements / 3DS2 en cours (isolés par pool)
          </p>
        </div>

        <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[#52525B]">
            Planchers protégés
          </p>
          <p
            className="mt-1 tabular-nums text-sm font-semibold text-[#18181B]"
            data-admin="kpi-floors"
          >
            {context.saleMode === 'CLASSIC'
              ? `Stock min. : ${context.minClassicStock}`
              : `Quota min. : ${context.minPreorderQuota}`}
          </p>
          <p className="mt-1 tabular-nums text-xs text-[#52525B]">
            Seuil alerte bas : {context.lowStockThreshold}
          </p>
        </div>
      </section>

      {context.pendingPreorderOwed > 0 && context.saleMode === 'CLASSIC' ? (
        <div
          data-admin="preorder-owed-reminder"
          className="rounded-[10px] border border-[#C5A049] bg-[#FAF3E1] px-4 py-3 text-sm text-[#6E4F0E]"
        >
          <strong className="font-semibold">Rappel d’engagement précommande :</strong>{' '}
          <span className="tabular-nums font-semibold">{context.pendingPreorderOwed}</span> unité(s)
          restent dues aux commandes <code className="font-mono text-xs">PREORDER_PAID</code>. Elles
          seront soldées lors de l’expédition.
        </div>
      ) : null}

      {loadingContext ? (
        <p className="text-xs text-[#52525B]" aria-live="polite">
          Actualisation des compteurs et de l’historique…
        </p>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          aria-live="assertive"
          data-admin="stock-panel-error"
          className="rounded-[8px] border border-[#B91C1C] bg-[#B91C1C]/5 px-4 py-3 text-sm font-semibold text-[#B91C1C]"
        >
          {errorMessage}
        </div>
      ) : null}

      {context.saleMode === 'CLASSIC' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Arrivage avion/bateau ou ajustement manuel */}
          <form
            onSubmit={handleAdjustStockSubmit}
            data-admin="form-adjust-stock"
            className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Ship className="h-4 w-4 text-[#7E5E16]" aria-hidden="true" />
                <h3 className="font-serif text-xl font-semibold text-[#18181B]">
                  Arrivage (avion / bateau) &amp; Ajustement
                </h3>
              </div>
              <p className="text-xs text-[#52525B]">
                Ajoutez un arrivage reçu ou corrigez le stock physique. Toute variation est
                journalisée.
              </p>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-[#18181B]">Type de mouvement</legend>
              <div className="flex flex-wrap gap-3">
                <label className="focus-within:ring-2 focus-within:ring-[#18181B] inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] border border-[#71717A] bg-[#FAF9F7] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="adjust-reason"
                    value="ARRIVAL"
                    checked={adjustReason === 'ARRIVAL'}
                    onChange={() => setAdjustReason('ARRIVAL')}
                    className="h-4 w-4 accent-[#7E5E16]"
                  />
                  <span>Arrivage (avion / bateau)</span>
                </label>
                <label className="focus-within:ring-2 focus-within:ring-[#18181B] inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] border border-[#71717A] bg-[#FAF9F7] px-3 py-2 text-sm">
                  <input
                    type="radio"
                    name="adjust-reason"
                    value="ADJUSTMENT"
                    checked={adjustReason === 'ADJUSTMENT'}
                    onChange={() => setAdjustReason('ADJUSTMENT')}
                    className="h-4 w-4 accent-[#7E5E16]"
                  />
                  <span>Ajustement manuel</span>
                </label>
              </div>
            </fieldset>

            <div className="space-y-1">
              <label htmlFor="stock-delta" className="block text-sm font-semibold text-[#18181B]">
                Variation de quantité (delta + / -) *
              </label>
              <Input
                id="stock-delta"
                name="delta"
                type="number"
                step="any"
                placeholder="Ex. 200 ou -5"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                data-admin="stock-delta-input"
              />
              <p className="tabular-nums text-xs text-[#52525B]">
                Stock actuel : {context.stockQuantity} · Plancher réservations :{' '}
                {context.minClassicStock}
                {deltaPreviewValid ? ` → Stock cible : ${projectedStock}` : ''}
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="stock-batch-label"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Libellé de lot / vague
              </label>
              <Input
                id="stock-batch-label"
                name="batchLabel"
                maxLength={160}
                placeholder="Ex. Vague bateau #2"
                value={adjustBatchLabel}
                onChange={(e) => setAdjustBatchLabel(e.target.value)}
                data-admin="stock-batch-label-input"
              />
            </div>

            <Button
              type="submit"
              variant="card"
              disabled={submitting}
              className="max-w-full whitespace-normal text-center"
              data-admin="stock-adjust-submit"
            >
              <PackagePlus className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
              {submitting ? 'Validation…' : 'Valider le mouvement'}
            </Button>
          </form>

          {/* Passage Classique -> Précommande */}
          <form
            onSubmit={handleSwitchToPreorderSubmit}
            data-admin="form-switch-to-preorder"
            className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-[#7E5E16]" aria-hidden="true" />
                <h3 className="font-serif text-xl font-semibold text-[#18181B]">
                  Passer en Précommande
                </h3>
              </div>
              <p className="text-xs text-[#52525B]">
                Ouvre les précommandes avec un quota total et une fenêtre d’expédition obligatoire.
                Les réservations classiques en cours restent isolées.
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="switch-preorder-quota"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Quota précommande total *
              </label>
              <Input
                id="switch-preorder-quota"
                name="preorderQuota"
                type="number"
                min={0}
                value={switchPreorderQuota}
                onChange={(e) => {
                  dirtyRef.current.switchPreorder = true;
                  setSwitchPreorderQuota(e.target.value);
                }}
                data-admin="switch-preorder-quota-input"
              />
              <p className="tabular-nums text-xs text-[#52525B]">
                Plancher minimum : {context.minPreorderQuota}
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="switch-preorder-window"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Fenêtre d’expédition *
              </label>
              <Input
                id="switch-preorder-window"
                name="preorderShipWindow"
                maxLength={200}
                placeholder="Ex. Expédition nov. 2026"
                value={switchPreorderWindow}
                onChange={(e) => {
                  dirtyRef.current.switchPreorder = true;
                  setSwitchPreorderWindow(e.target.value);
                }}
                data-admin="switch-preorder-window-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="switch-preorder-batch"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Libellé de campagne
              </label>
              <Input
                id="switch-preorder-batch"
                name="batchLabel"
                maxLength={160}
                placeholder="Ex. Prévente 2027"
                value={switchPreorderBatch}
                onChange={(e) => setSwitchPreorderBatch(e.target.value)}
                data-admin="switch-preorder-batch-input"
              />
            </div>

            <Button
              type="submit"
              variant="outline"
              disabled={submitting}
              className="max-w-full whitespace-normal rounded-[8px] text-center"
              data-admin="switch-to-preorder-submit"
            >
              {submitting ? 'Bascule…' : 'Activer le mode précommande'}
            </Button>
          </form>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Configuration précommande */}
          <form
            onSubmit={handleUpdatePreorderSubmit}
            data-admin="form-update-preorder"
            className="space-y-4 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-5"
          >
            <div className="space-y-1">
              <h3 className="font-serif text-xl font-semibold text-[#18181B]">
                Pilotage de la Précommande
              </h3>
              <p className="tabular-nums text-xs text-[#52525B]">
                Vendues : {context.preorderSoldCount} · Dues PREORDER_PAID :{' '}
                {context.pendingPreorderOwed} · Réservations préco. actives :{' '}
                {context.activePreorderReserved} · Plancher quota : {context.minPreorderQuota}
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="preorder-quota"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Quota précommande total *
              </label>
              <Input
                id="preorder-quota"
                name="preorderQuota"
                type="number"
                step="any"
                value={preorderQuotaInput}
                onChange={(e) => {
                  dirtyRef.current.preorder = true;
                  setPreorderQuotaInput(e.target.value);
                }}
                data-admin="preorder-quota-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="preorder-ship-window"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Fenêtre d’expédition *
              </label>
              <Input
                id="preorder-ship-window"
                name="preorderShipWindow"
                maxLength={200}
                placeholder="Ex. Expédition nov. 2026"
                value={preorderShipWindowInput}
                onChange={(e) => {
                  dirtyRef.current.preorder = true;
                  setPreorderShipWindowInput(e.target.value);
                }}
                data-admin="preorder-ship-window-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="preorder-batch-label"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Libellé de lot / vague
              </label>
              <Input
                id="preorder-batch-label"
                name="batchLabel"
                maxLength={160}
                placeholder="Ex. Prévente 2027"
                value={preorderBatchInput}
                onChange={(e) => setPreorderBatchInput(e.target.value)}
                data-admin="preorder-batch-label-input"
              />
            </div>

            <Button
              type="submit"
              variant="card"
              disabled={submitting}
              className="max-w-full whitespace-normal text-center"
              data-admin="preorder-config-submit"
            >
              {submitting ? 'Enregistrement…' : 'Enregistrer la précommande'}
            </Button>
          </form>

          {/* Assistant Arrivage & Bascule PREORDER -> CLASSIC */}
          <form
            onSubmit={handleSwitchToClassicSubmit}
            data-admin="form-switch-to-classic"
            className="space-y-4 rounded-[12px] border border-[#C5A049] bg-[#FAF9F7] p-5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Plane className="h-4 w-4 text-[#7E5E16]" aria-hidden="true" />
                <h3 className="font-serif text-xl font-semibold text-[#18181B]">
                  Arrivage &amp; Bascule en vente Classique
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-[#52525B]">
                Le stock classique ne correspond qu’au <strong>surplus libre disponible</strong>{' '}
                après réservation des{' '}
                <span className="tabular-nums font-semibold text-[#18181B]">
                  {context.pendingPreorderOwed}
                </span>{' '}
                unité(s) dues (<code className="font-mono text-[11px]">PREORDER_PAID</code>). Les
                commandes prépayées et réservations{' '}
                <code className="font-mono text-[11px]">PREORDER</code> (3DS2) restent intactes.
              </p>
            </div>

            <div className="space-y-1 rounded-[8px] border border-[#E4E2DD] bg-[#FFFFFF] p-3">
              <label
                htmlFor="arrival-received"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Quantité physique reçue (assistant)
              </label>
              <Input
                id="arrival-received"
                name="receivedUnits"
                type="number"
                min={0}
                placeholder="Ex. 100"
                value={arrivalReceivedInput}
                onChange={(e) => handleArrivalReceivedChange(e.target.value)}
                data-admin="arrival-received-input"
              />
              <p className="tabular-nums text-xs text-[#52525B]" data-admin="surplus-formula-preview">
                {hasReceivedPreview
                  ? `${parsedReceivedPreview} reçue(s) − ${context.pendingPreorderOwed} due(s) = ${computeFreeSurplusFromArrival(parsedReceivedPreview, context.pendingPreorderOwed)} unité(s) de surplus libre`
                  : `Saisissez la quantité reçue pour pré-calculer le surplus au-delà des ${context.pendingPreorderOwed} due(s).`}
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="free-surplus-stock"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Surplus libre disponible en vente classique *
              </label>
              <Input
                id="free-surplus-stock"
                name="freeSurplusStock"
                type="number"
                step="any"
                min={0}
                value={freeSurplusInput}
                onChange={(e) => {
                  dirtyRef.current.switchClassic = true;
                  setFreeSurplusInput(e.target.value);
                }}
                data-admin="free-surplus-input"
              />
              <p className="tabular-nums text-xs text-[#52525B]">
                Plancher réservations classiques : {context.activeClassicReserved}
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="switch-classic-batch"
                className="block text-sm font-semibold text-[#18181B]"
              >
                Libellé d’arrivage
              </label>
              <Input
                id="switch-classic-batch"
                name="batchLabel"
                maxLength={160}
                placeholder="Ex. Vague avion #1"
                value={switchClassicBatchInput}
                onChange={(e) => setSwitchClassicBatchInput(e.target.value)}
                data-admin="switch-classic-batch-input"
              />
            </div>

            <Button
              type="submit"
              variant="card"
              disabled={submitting}
              className="max-w-full whitespace-normal text-center"
              data-admin="switch-to-classic-submit"
            >
              <ArrowRightLeft className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
              {submitting ? 'Bascule…' : 'Basculer en vente classique'}
            </Button>
          </form>
        </div>
      )}

      {/* Historique des mouvements stock_adjustments */}
      <section
        aria-labelledby="stock-history-heading"
        className="space-y-3 rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] p-5"
        data-admin="stock-adjustments-history"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="stock-history-heading" className="font-serif text-xl font-semibold text-[#18181B]">
            Journal des mouvements
          </h3>
          <span className="tabular-nums text-xs text-[#52525B]">
            {context.adjustments.length} entrée(s) récente(s)
          </span>
        </div>

        {context.adjustments.length === 0 ? (
          <p className="text-sm text-[#52525B]" data-admin="stock-history-empty">
            Aucun mouvement journalisé pour ce produit pour l’instant.
          </p>
        ) : (
          <>
            {/* Mobile < 640 px */}
            <ul className="space-y-2 sm:hidden" data-admin="stock-history-mobile">
              {context.adjustments.map((entry) => (
                <li
                  key={entry.id}
                  className="space-y-1 rounded-[8px] border border-[#E4E2DD] bg-[#FAF9F7] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#18181B]">
                      {formatReasonLabel(entry.reason)}
                    </span>
                    <span className="tabular-nums font-bold text-[#18181B]">
                      {formatDelta(entry.delta)}
                    </span>
                  </div>
                  <p className="text-[#52525B]">
                    {PRODUCT_SALE_MODE_LABELS[entry.saleMode]} ·{' '}
                    {entry.batchLabel ? entry.batchLabel : 'Sans libellé'}
                  </p>
                  <p className="tabular-nums text-[#52525B]">
                    {formatDateTimeFr(entry.createdAt)} ·{' '}
                    {entry.adminName ?? entry.adminEmail ?? 'Système'}
                  </p>
                </li>
              ))}
            </ul>

            {/* Table >= 640 px */}
            <div
              tabIndex={0}
              className="focus-ring-light hidden overflow-x-auto rounded-[8px] border border-[#E4E2DD] sm:block"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#E4E2DD] bg-[#FAF9F7] uppercase tracking-[0.04em] text-[#52525B]">
                  <tr>
                    <th scope="col" className="px-3 py-2.5">
                      Date
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      Mode
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      Motif
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      Variation
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      Lot / Vague
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      Admin
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E2DD]">
                  {context.adjustments.map((entry) => (
                    <tr key={entry.id}>
                      <td className="tabular-nums whitespace-nowrap px-3 py-2.5 text-[#52525B]">
                        {formatDateTimeFr(entry.createdAt)}
                      </td>
                      <td className="px-3 py-2.5 text-[#18181B]">
                        {PRODUCT_SALE_MODE_LABELS[entry.saleMode]}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-[#18181B]">
                        {formatReasonLabel(entry.reason)}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 font-semibold text-[#18181B]">
                        {formatDelta(entry.delta)}
                      </td>
                      <td className="px-3 py-2.5 text-[#52525B]">
                        {entry.batchLabel ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-[#52525B]">
                        {entry.adminName ?? entry.adminEmail ?? 'Système'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Modale de confirmation avant passage à 0 disponible */}
      <ModaleAdmin
        open={pendingZeroAction !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingZeroAction(null);
          }
        }}
        title={pendingZeroAction?.title ?? ''}
        description={pendingZeroAction?.description ?? ''}
        confirmLabel={pendingZeroAction?.confirmLabel ?? 'Confirmer'}
        pending={submitting}
        onConfirm={() => {
          if (!pendingZeroAction) {
            return;
          }
          const operation = pendingZeroAction.payload.operation;
          const isSwitchClassic = operation === 'SWITCH_TO_CLASSIC';
          const isSwitchPreorder = operation === 'SWITCH_TO_PREORDER';
          const isUpdatePreorder = operation === 'UPDATE_PREORDER';

          const defaultReset = () => {
            if (operation === 'ADJUST_STOCK') {
              setAdjustDelta('');
              setAdjustBatchLabel('');
            } else if (isUpdatePreorder) {
              setPreorderBatchInput('');
            } else if (isSwitchClassic) {
              setArrivalReceivedInput('');
              setSwitchClassicBatchInput('');
            } else if (isSwitchPreorder) {
              setSwitchPreorderBatch('');
            }
          };

          return executeOperation(
            { ...pendingZeroAction.payload, confirmZeroAvailable: true },
            (updatedCtx) => {
              const label = updatedCtx.availability.label;
              const title = isSwitchClassic
                ? `Bascule en classique confirmée (${label})`
                : isSwitchPreorder
                  ? `Passage en précommande confirmé (${label})`
                  : isUpdatePreorder
                    ? `Quota précommande mis à jour (${label})`
                    : `Stock ramené à 0 disponible (${label})`;
              return {
                title,
                description: `Le produit « ${updatedCtx.title} » affiche désormais « ${label} » en boutique.`,
              };
            },
            pendingZeroAction.resetFields ?? defaultReset,
          );
        }}
      />
    </div>
  );
}
